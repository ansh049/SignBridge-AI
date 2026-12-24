"""PyTorch Bidirectional LSTM trainer for isolated ISL sign classification.

Upgrades included:
  - ISL-aware sequence augmentations (spatial scale/rotation, horizontal mirror with
    left/right hand swap, temporal speed warp, joint dropout/occlusion simulation).
  - Signer-independent split leakage validation (checks `signer_id` when present).
  - Class-weighted CrossEntropyLoss with label smoothing + CosineAnnealingLR.
  - Calibration metrics (Expected Calibration Error, Brier score, temperature scaling).
"""

from __future__ import annotations

import argparse
import json
import random
import time
from pathlib import Path
from typing import Any

import numpy as np
import torch
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    precision_recall_fscore_support,
)
from torch import nn
from torch.utils.data import DataLoader, Dataset

REPO_ROOT = Path(__file__).resolve().parents[2]
FEATURE_DIM = 220
LEFT_HAND_DIM = 84
RIGHT_HAND_DIM = 84
POSE_DIM = 52
DEFAULT_SEQ_LEN = 45
DEFAULT_CHECKPOINT_DIR = REPO_ROOT / "ml" / "checkpoints"


def set_seed(seed: int) -> None:
    """Set deterministic seeds for reproducible experiments."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


class SignBiLSTM(nn.Module):
    """Bidirectional LSTM sequence classifier with masked temporal mean pooling."""

    def __init__(
        self,
        input_dim: int = FEATURE_DIM,
        hidden_dim: int = 128,
        num_layers: int = 2,
        num_classes: int = 5,
        dropout: float = 0.25,
    ) -> None:
        super().__init__()
        self.input_dim = input_dim
        self.hidden_dim = hidden_dim
        self.num_layers = num_layers
        self.num_classes = num_classes

        self.input_proj = nn.Sequential(
            nn.Linear(input_dim, hidden_dim),
            nn.LayerNorm(hidden_dim),
            nn.GELU(),
            nn.Dropout(dropout),
        )
        self.lstm = nn.LSTM(
            input_size=hidden_dim,
            hidden_size=hidden_dim,
            num_layers=num_layers,
            batch_first=True,
            bidirectional=True,
            dropout=dropout if num_layers > 1 else 0.0,
        )
        self.classifier = nn.Sequential(
            nn.LayerNorm(hidden_dim * 2),
            nn.Dropout(dropout),
            nn.Linear(hidden_dim * 2, num_classes),
        )

    def forward(self, x: torch.Tensor, mask: torch.Tensor | None = None) -> torch.Tensor:
        h = self.input_proj(x)
        lstm_out, _ = self.lstm(h)
        if mask is not None:
            weights = mask.unsqueeze(-1).float()
            denom = weights.sum(dim=1).clamp(min=1.0)
            pooled = (lstm_out * weights).sum(dim=1) / denom
        else:
            pooled = lstm_out.mean(dim=1)
        return self.classifier(pooled)


def _augment_landmark_sequence(
    feat: np.ndarray,
    mask: np.ndarray,
    noise_std: float = 0.015,
    p_mirror: float = 0.35,
    p_dropout: float = 0.25,
) -> tuple[np.ndarray, np.ndarray]:
    """Apply ISL-preserving geometric, temporal, and occlusion augmentations."""
    out = feat.copy()
    m = mask.copy()
    t_len, dim = out.shape
    valid_len = int(np.sum(m > 0.5))
    if valid_len <= 2:
        return out, m

    if dim == FEATURE_DIM:
        # 1. Temporal speed warp on valid frames
        if random.random() < 0.5:
            speed = random.uniform(0.85, 1.15)
            new_len = max(4, min(t_len, int(round(valid_len * speed))))
            src_idx = np.linspace(0.0, valid_len - 1, num=valid_len)
            dst_idx = np.linspace(0.0, valid_len - 1, num=new_len)
            warped = np.zeros_like(out)
            for col in range(dim):
                warped[:new_len, col] = np.interp(dst_idx, src_idx, out[:valid_len, col])
            out = warped
            m[:] = 0.0
            m[:new_len] = 1.0
            valid_len = new_len

        coords = out[:valid_len].reshape(valid_len, 55, 4)

        # 2. Random spatial scale + 2D rotation around normalized shoulder origin
        scale = random.uniform(0.90, 1.10)
        angle = np.deg2rad(random.uniform(-12.0, 12.0))
        cos_a, sin_a = np.cos(angle), np.sin(angle)
        x = coords[:, :, 0] * scale
        y = coords[:, :, 1] * scale
        coords[:, :, 0] = cos_a * x - sin_a * y
        coords[:, :, 1] = sin_a * x + cos_a * y

        # 3. Horizontal mirror with left/right hand swap
        if random.random() < p_mirror:
            coords[:, :, 0] = -coords[:, :, 0]
            left_copy = coords[:, :21, :].copy()
            coords[:, :21, :] = coords[:, 21:42, :]
            coords[:, 21:42, :] = left_copy

        # 4. Simulate brief hand occlusion / frame dropout
        if random.random() < p_dropout:
            drop_start = random.randint(0, max(0, valid_len - 3))
            drop_len = random.randint(1, min(4, valid_len - drop_start))
            hand_slice = slice(0, 21) if random.random() < 0.5 else slice(21, 42)
            coords[drop_start : drop_start + drop_len, hand_slice, :] = 0.0

        out[:valid_len] = coords.reshape(valid_len, dim)

    # 5. Additive Gaussian landmark jitter
    noise = np.random.normal(0.0, noise_std, size=out.shape).astype(np.float32)
    out = out + noise * m[:, None]
    return out.astype(np.float32), m.astype(np.float32)


class SignSequenceDataset(Dataset):
    """Dataset wrapping preprocessed (features, mask, label_idx) arrays."""

    def __init__(
        self,
        features: np.ndarray,
        masks: np.ndarray,
        labels: np.ndarray,
        augment: bool = False,
        noise_std: float = 0.015,
    ) -> None:
        self.features = features.astype(np.float32)
        self.masks = masks.astype(np.float32)
        self.labels = labels.astype(np.int64)
        self.augment = augment
        self.noise_std = noise_std

    def __len__(self) -> int:
        return len(self.labels)

    def __getitem__(self, idx: int) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        feat = self.features[idx]
        mask = self.masks[idx]
        if self.augment:
            feat, mask = _augment_landmark_sequence(feat, mask, noise_std=self.noise_std)
        else:
            feat = feat.copy()
            mask = mask.copy()
        return (
            torch.from_numpy(feat),
            torch.from_numpy(mask),
            torch.tensor(self.labels[idx], dtype=torch.long),
        )


def validate_signer_splits(
    signer_ids_by_split: dict[str, set[str]],
    strict: bool = False,
) -> list[str]:
    """Detect signer overlap across train/val/test splits to avoid inflated metrics."""
    warnings: list[str] = []
    pairs = (("train", "val"), ("train", "test"), ("val", "test"))
    for a, b in pairs:
        overlap = sorted(signer_ids_by_split.get(a, set()) & signer_ids_by_split.get(b, set()))
        if overlap:
            warnings.append(f"Signer overlap between {a} and {b}: {overlap}")
    if strict and warnings:
        raise ValueError("Signer-independent split check failed: " + " | ".join(warnings))
    return warnings


def load_npz_dataset(
    data_dir: Path,
    strict_signer_split: bool = False,
) -> tuple[dict[str, tuple[np.ndarray, np.ndarray, np.ndarray]], list[str]]:
    """Load train/val/test splits created by `ml/scripts/extract_keypoints.py`."""
    splits_path = data_dir / "splits.json"
    if not splits_path.exists():
        raise FileNotFoundError(f"splits.json not found in {data_dir}")

    splits_raw: dict[str, list[str]] = json.loads(splits_path.read_text(encoding="utf-8"))
    all_labels: set[str] = set()
    loaded_raw: dict[str, list[tuple[np.ndarray, np.ndarray, str]]] = {}
    signer_ids_by_split: dict[str, set[str]] = {"train": set(), "val": set(), "test": set()}

    for split_name in ("train", "val", "test"):
        entries = splits_raw.get(split_name, [])
        items: list[tuple[np.ndarray, np.ndarray, str]] = []
        for rel_path in entries:
            npz_path = data_dir / rel_path
            with np.load(npz_path, allow_pickle=False) as data:
                feat = data["features"].astype(np.float32)
                mask = data["mask"].astype(np.float32)
                label = str(data["label"].item())
                if "signer_id" in data.files:
                    signer_ids_by_split[split_name].add(str(data["signer_id"].item()))
            all_labels.add(label)
            items.append((feat, mask, label))
        loaded_raw[split_name] = items

    signer_warnings = validate_signer_splits(signer_ids_by_split, strict=strict_signer_split)
    for w in signer_warnings:
        print(f"WARNING: {w}")

    label_names = sorted(all_labels)
    label_to_idx = {name: i for i, name in enumerate(label_names)}

    result: dict[str, tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
    for split_name, items in loaded_raw.items():
        if not items:
            result[split_name] = (
                np.zeros((0, DEFAULT_SEQ_LEN, FEATURE_DIM), dtype=np.float32),
                np.zeros((0, DEFAULT_SEQ_LEN), dtype=np.float32),
                np.zeros((0,), dtype=np.int64),
            )
            continue
        feats = np.stack([x[0] for x in items], axis=0)
        masks = np.stack([x[1] for x in items], axis=0)
        labels = np.array([label_to_idx[x[2]] for x in items], dtype=np.int64)
        result[split_name] = (feats, masks, labels)

    return result, label_names


def generate_in_memory_smoke_data(
    num_classes: int = 5,
    samples_per_split: tuple[int, int, int] = (40, 15, 15),
    seq_len: int = DEFAULT_SEQ_LEN,
    input_dim: int = FEATURE_DIM,
    seed: int = 42,
) -> tuple[dict[str, tuple[np.ndarray, np.ndarray, np.ndarray]], list[str]]:
    """Generate separable synthetic temporal sequences for pipeline smoke testing."""
    rng = np.random.default_rng(seed)
    label_names = [f"SIGN_{i:02d}" for i in range(num_classes)]
    prototypes = rng.normal(0.0, 0.8, size=(num_classes, input_dim)).astype(np.float32)
    t = np.linspace(0.0, 2.0 * np.pi, seq_len, dtype=np.float32)

    splits: dict[str, tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
    for split_name, count in zip(("train", "val", "test"), samples_per_split, strict=True):
        feats = np.zeros((count, seq_len, input_dim), dtype=np.float32)
        masks = np.ones((count, seq_len), dtype=np.float32)
        labels = np.zeros((count,), dtype=np.int64)
        for i in range(count):
            cls = i % num_classes
            freq = 1.0 + 0.35 * cls
            wave = np.sin(freq * t)[:, None]
            valid_len = int(rng.integers(max(10, seq_len // 2), seq_len + 1))
            seq = prototypes[cls][None, :] * wave + rng.normal(0.0, 0.15, size=(seq_len, input_dim))
            feats[i, :valid_len] = seq[:valid_len]
            masks[i, valid_len:] = 0.0
            labels[i] = cls
        splits[split_name] = (feats, masks, labels)

    return splits, label_names


def topk_accuracy(logits: np.ndarray, targets: np.ndarray, k: int = 5) -> float:
    if len(targets) == 0:
        return 0.0
    k_eff = min(k, logits.shape[1])
    topk_preds = np.argsort(logits, axis=1)[:, -k_eff:]
    hits = np.any(topk_preds == targets[:, None], axis=1)
    return float(np.mean(hits))


def _softmax_np(logits: np.ndarray) -> np.ndarray:
    shifted = logits - np.max(logits, axis=1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.sum(exps, axis=1, keepdims=True)


def compute_calibration_metrics(
    logits: np.ndarray,
    targets: np.ndarray,
    n_bins: int = 10,
) -> dict[str, float]:
    """Compute Expected Calibration Error (ECE) and multiclass Brier score."""
    if len(targets) == 0:
        return {"ece": 0.0, "brier_score": 0.0}
    probs = _softmax_np(logits)
    confidences = np.max(probs, axis=1)
    preds = np.argmax(probs, axis=1)
    correct = (preds == targets).astype(np.float64)

    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    for i in range(n_bins):
        in_bin = (confidences > bins[i]) & (confidences <= bins[i + 1])
        if np.any(in_bin):
            ece += (np.sum(in_bin) / len(targets)) * abs(
                float(np.mean(correct[in_bin])) - float(np.mean(confidences[in_bin]))
            )

    one_hot = np.zeros_like(probs)
    one_hot[np.arange(len(targets)), targets] = 1.0
    brier = float(np.mean(np.sum((probs - one_hot) ** 2, axis=1)))
    return {"ece": round(float(ece), 5), "brier_score": round(brier, 5)}


def _compute_class_weights(labels: np.ndarray, num_classes: int) -> torch.Tensor:
    counts = np.bincount(labels, minlength=num_classes).astype(np.float32)
    counts = np.maximum(counts, 1.0)
    weights = counts.sum() / (num_classes * counts)
    return torch.tensor(weights, dtype=torch.float32)


@torch.no_grad()
def evaluate_model(
    model: nn.Module,
    loader: DataLoader,
    device: torch.device,
    label_names: list[str],
    temperature: float = 1.0,
    amp_enabled: bool = False,
) -> dict[str, Any]:
    """Compute loss, top-1, top-5, macro P/R/F1, calibration (ECE/Brier), and confusion matrix."""
    model.eval()
    criterion = nn.CrossEntropyLoss()
    all_logits: list[np.ndarray] = []
    all_targets: list[np.ndarray] = []
    total_loss = 0.0
    total_count = 0
    non_blocking = device.type == "cuda"

    for x, mask, y in loader:
        x = x.to(device, non_blocking=non_blocking)
        mask = mask.to(device, non_blocking=non_blocking)
        y = y.to(device, non_blocking=non_blocking)
        with torch.amp.autocast("cuda", enabled=amp_enabled and device.type == "cuda"):
            logits = model(x, mask) / max(temperature, 1e-3)
            loss = criterion(logits, y)
        bs = y.size(0)
        total_loss += float(loss.item()) * bs
        total_count += bs
        all_logits.append(logits.float().cpu().numpy())
        all_targets.append(y.cpu().numpy())

    if total_count == 0:
        return {
            "loss": 0.0,
            "top1_accuracy": 0.0,
            "top5_accuracy": 0.0,
            "macro_f1": 0.0,
            "calibration": {"ece": 0.0, "brier_score": 0.0},
        }

    logits_np = np.concatenate(all_logits, axis=0)
    targets_np = np.concatenate(all_targets, axis=0)
    preds_np = np.argmax(logits_np, axis=1)

    prec, rec, f1, _ = precision_recall_fscore_support(
        targets_np, preds_np, average="macro", zero_division=0
    )
    label_indices = list(range(len(label_names)))
    cm = confusion_matrix(targets_np, preds_np, labels=label_indices).tolist()
    per_class = classification_report(
        targets_np,
        preds_np,
        labels=label_indices,
        target_names=label_names,
        output_dict=True,
        zero_division=0,
    )
    calibration = compute_calibration_metrics(logits_np, targets_np)

    return {
        "loss": total_loss / total_count,
        "top1_accuracy": float(np.mean(preds_np == targets_np)),
        "top5_accuracy": topk_accuracy(logits_np, targets_np, k=5),
        "macro_precision": float(prec),
        "macro_recall": float(rec),
        "macro_f1": float(f1),
        "calibration": calibration,
        "confusion_matrix": cm,
        "per_class": per_class,
        "num_samples": total_count,
    }


def resolve_device(device_pref: str = "auto", require_gpu: bool = False) -> torch.device:
    """Resolve training device (`auto`, `cuda`, or `cpu`)."""
    pref = device_pref.lower()
    if pref == "cpu":
        if require_gpu:
            raise RuntimeError("GPU required (--require-gpu) but --device cpu was specified.")
        return torch.device("cpu")
    if pref == "cuda":
        if not torch.cuda.is_available():
            raise RuntimeError(
                "CUDA GPU requested (--device cuda) but torch.cuda.is_available() is False. "
                "In Google Colab, switch to Runtime -> Change runtime type -> T4 GPU."
            )
        return torch.device("cuda")
    if require_gpu and not torch.cuda.is_available():
        raise RuntimeError(
            "GPU required (--require-gpu) but no CUDA GPU was detected. "
            "In Google Colab, switch to Runtime -> Change runtime type -> T4 GPU."
        )
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


def train_and_evaluate(
    splits: dict[str, tuple[np.ndarray, np.ndarray, np.ndarray]],
    label_names: list[str],
    output_dir: Path,
    epochs: int = 12,
    batch_size: int = 16,
    hidden_dim: int = 64,
    num_layers: int = 2,
    lr: float = 1e-3,
    patience: int = 5,
    label_smoothing: float = 0.05,
    seed: int = 42,
    mode_tag: str = "real",
    device_pref: str = "auto",
    require_gpu: bool = False,
    use_amp: bool = True,
    num_workers: int = 0,
) -> dict[str, Any]:
    """Train SignBiLSTM with CUDA GPU acceleration, AMP, augmentations, class weighting, and calibration."""
    set_seed(seed)
    device = resolve_device(device_pref=device_pref, require_gpu=require_gpu)
    is_cuda = device.type == "cuda"
    amp_enabled = bool(use_amp and is_cuda)
    non_blocking = is_cuda
    gpu_name = torch.cuda.get_device_name(0) if is_cuda else None
    if is_cuda:
        torch.backends.cudnn.benchmark = True

    train_f, train_m, train_y = splits["train"]
    val_f, val_m, val_y = splits["val"]
    test_f, test_m, test_y = splits["test"]

    if len(train_y) == 0:
        raise ValueError("Training split is empty.")

    input_dim = int(train_f.shape[2])
    seq_len = int(train_f.shape[1])
    num_classes = len(label_names)

    loader_kwargs: dict[str, Any] = {
        "batch_size": batch_size,
        "pin_memory": is_cuda,
        "num_workers": max(0, int(num_workers)),
    }
    train_loader = DataLoader(
        SignSequenceDataset(train_f, train_m, train_y, augment=True),
        shuffle=True,
        **loader_kwargs,
    )
    val_loader = DataLoader(
        SignSequenceDataset(val_f, val_m, val_y, augment=False),
        shuffle=False,
        **loader_kwargs,
    )
    test_loader = DataLoader(
        SignSequenceDataset(test_f, test_m, test_y, augment=False),
        shuffle=False,
        **loader_kwargs,
    )

    model = SignBiLSTM(
        input_dim=input_dim,
        hidden_dim=hidden_dim,
        num_layers=num_layers,
        num_classes=num_classes,
    ).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(epochs, 1))
    class_weights = _compute_class_weights(train_y, num_classes).to(device)
    criterion = nn.CrossEntropyLoss(weight=class_weights, label_smoothing=label_smoothing)
    scaler = torch.amp.GradScaler("cuda", enabled=amp_enabled)

    output_dir.mkdir(parents=True, exist_ok=True)
    ckpt_path = output_dir / "isl_bilstm_best.pt"
    label_map_path = output_dir / "label_map.json"
    metrics_path = output_dir / "eval_metrics.json"

    best_score = -1.0
    best_epoch = 0
    epochs_without_improve = 0
    history: list[dict[str, float]] = []
    start_time = time.perf_counter()

    for epoch in range(1, epochs + 1):
        model.train()
        running_loss = 0.0
        seen = 0
        for x, mask, y in train_loader:
            x = x.to(device, non_blocking=non_blocking)
            mask = mask.to(device, non_blocking=non_blocking)
            y = y.to(device, non_blocking=non_blocking)
            optimizer.zero_grad(set_to_none=True)
            with torch.amp.autocast("cuda", enabled=amp_enabled):
                logits = model(x, mask)
                loss = criterion(logits, y)
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
            scaler.step(optimizer)
            scaler.update()
            bs = y.size(0)
            running_loss += float(loss.item()) * bs
            seen += bs

        scheduler.step()
        train_loss = running_loss / max(seen, 1)
        val_metrics = evaluate_model(
            model, val_loader, device, label_names, amp_enabled=amp_enabled
        )
        score = val_metrics["macro_f1"] if len(val_y) > 0 else -train_loss

        history.append(
            {
                "epoch": epoch,
                "train_loss": train_loss,
                "val_loss": val_metrics["loss"],
                "val_top1": val_metrics["top1_accuracy"],
                "val_macro_f1": val_metrics["macro_f1"],
                "val_ece": val_metrics["calibration"]["ece"],
            }
        )

        if score > best_score or best_epoch == 0:
            best_score = score
            best_epoch = epoch
            epochs_without_improve = 0
            torch.save(
                {
                    "model_state_dict": model.state_dict(),
                    "config": {
                        "input_dim": input_dim,
                        "seq_len": seq_len,
                        "hidden_dim": hidden_dim,
                        "num_layers": num_layers,
                        "num_classes": num_classes,
                    },
                    "label_names": label_names,
                    "epoch": epoch,
                    "val_macro_f1": val_metrics["macro_f1"],
                },
                ckpt_path,
            )
        else:
            epochs_without_improve += 1
            if epochs_without_improve >= patience:
                break

    training_time_sec = time.perf_counter() - start_time

    best_ckpt = torch.load(ckpt_path, map_location=device, weights_only=True)
    model.load_state_dict(best_ckpt["model_state_dict"])
    test_metrics = evaluate_model(
        model, test_loader, device, label_names, amp_enabled=amp_enabled
    )

    sample_preds: list[dict[str, Any]] = []
    if len(test_y) > 0:
        model.eval()
        with torch.no_grad(), torch.amp.autocast("cuda", enabled=amp_enabled):
            sx = torch.from_numpy(test_f[:3]).to(device, non_blocking=non_blocking)
            sm = torch.from_numpy(test_m[:3]).to(device, non_blocking=non_blocking)
            probs = torch.softmax(model(sx, sm), dim=-1).float().cpu().numpy()
        for i in range(len(probs)):
            pred_idx = int(np.argmax(probs[i]))
            sample_preds.append(
                {
                    "true_label": label_names[int(test_y[i])],
                    "predicted_label": label_names[pred_idx],
                    "confidence": float(probs[i, pred_idx]),
                }
            )

    label_map = {str(i): name for i, name in enumerate(label_names)}
    label_map_path.write_text(json.dumps(label_map, indent=2), encoding="utf-8")

    summary = {
        "mode": mode_tag,
        "device": str(device),
        "gpu_name": gpu_name,
        "amp_enabled": amp_enabled,
        "input_dim": input_dim,
        "seq_len": seq_len,
        "num_classes": num_classes,
        "best_epoch": best_epoch,
        "epochs_ran": len(history),
        "training_time_sec": round(training_time_sec, 3),
        "checkpoint_path": str(ckpt_path),
        "label_map_path": str(label_map_path),
        "test_metrics": test_metrics,
        "sample_predictions": sample_preds,
        "history": history,
        "disclaimer": (
            "Synthetic/smoke-test metrics verify pipeline correctness only; "
            "they are NOT benchmark results on real INCLUDE-50 ISL data."
            if mode_tag != "real"
            else "Evaluated on extracted dataset splits."
        ),
    }
    metrics_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Train isolated ISL BiLSTM classifier.")
    parser.add_argument("--data-dir", type=Path, default=None)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_CHECKPOINT_DIR)
    parser.add_argument("--smoke-test", action="store_true")
    parser.add_argument("--strict-signer-split", action="store_true")
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--hidden-dim", type=int, default=64)
    parser.add_argument("--num-layers", type=int, default=2)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--label-smoothing", type=float, default=0.05)
    parser.add_argument("--patience", type=int, default=5)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", choices=["auto", "cuda", "cpu"], default="auto")
    parser.add_argument("--require-gpu", action="store_true", help="Fail immediately if CUDA GPU is unavailable.")
    parser.add_argument("--amp", action=argparse.BooleanOptionalAction, default=True, help="Enable CUDA mixed precision (AMP).")
    parser.add_argument("--num-workers", type=int, default=0, help="DataLoader worker processes.")
    args = parser.parse_args()

    if args.smoke_test:
        splits, labels = generate_in_memory_smoke_data(seed=args.seed)
        tag = "synthetic_smoke_test"
    elif args.data_dir is not None:
        splits, labels = load_npz_dataset(args.data_dir, strict_signer_split=args.strict_signer_split)
        tag = "npz_dataset"
    else:
        raise SystemExit("Provide --smoke-test or --data-dir <path>.")

    summary = train_and_evaluate(
        splits=splits,
        label_names=labels,
        output_dir=args.output_dir,
        epochs=args.epochs,
        batch_size=args.batch_size,
        hidden_dim=args.hidden_dim,
        num_layers=args.num_layers,
        lr=args.lr,
        label_smoothing=args.label_smoothing,
        patience=args.patience,
        seed=args.seed,
        mode_tag=tag,
        device_pref=args.device,
        require_gpu=args.require_gpu,
        use_amp=args.amp,
        num_workers=args.num_workers,
    )
    compact = {k: v for k, v in summary.items() if k not in {"history"}}
    compact["test_metrics"] = {
        k: v for k, v in summary["test_metrics"].items() if k != "per_class"
    }
    print(json.dumps(compact, indent=2))


if __name__ == "__main__":
    main()
