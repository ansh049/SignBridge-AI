"""PyTorch Bidirectional LSTM baseline trainer for isolated ISL sign classification.

Supports two modes:
  1. `--data-dir <extracted_dir>`: Trains on real (or Stage 2 synthetic) `.npz`
     feature files referenced by `<extracted_dir>/splits.json`.
  2. `--smoke-test`: Generates in-memory separable synthetic landmark sequences,
     runs training + validation, saves a checkpoint + label map + evaluation
     report, and runs sample predictions to verify the ML pipeline end to end.

NOTE: This model performs isolated sign classification (one word/gloss per window),
NOT continuous sentence recognition.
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
        """Forward pass.

        Args:
            x: Float tensor of shape (batch, seq_len, input_dim).
            mask: Optional float tensor of shape (batch, seq_len) with 1=valid, 0=pad.
        """
        h = self.input_proj(x)
        lstm_out, _ = self.lstm(h)  # (batch, seq_len, hidden_dim * 2)

        if mask is not None:
            weights = mask.unsqueeze(-1).float()  # (batch, seq_len, 1)
            denom = weights.sum(dim=1).clamp(min=1.0)
            pooled = (lstm_out * weights).sum(dim=1) / denom
        else:
            pooled = lstm_out.mean(dim=1)

        return self.classifier(pooled)


class SignSequenceDataset(Dataset):
    """Dataset wrapping preprocessed (features, mask, label_idx) arrays."""

    def __init__(
        self,
        features: np.ndarray,
        masks: np.ndarray,
        labels: np.ndarray,
        augment: bool = False,
        noise_std: float = 0.01,
    ) -> None:
        self.features = features.astype(np.float32)
        self.masks = masks.astype(np.float32)
        self.labels = labels.astype(np.int64)
        self.augment = augment
        self.noise_std = noise_std

    def __len__(self) -> int:
        return len(self.labels)

    def __getitem__(self, idx: int) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        feat = self.features[idx].copy()
        mask = self.masks[idx].copy()
        if self.augment:
            noise = np.random.normal(0.0, self.noise_std, size=feat.shape).astype(np.float32)
            feat = feat + noise * mask[:, None]
        return torch.from_numpy(feat), torch.from_numpy(mask), torch.tensor(self.labels[idx], dtype=torch.long)


def load_npz_dataset(
    data_dir: Path,
) -> tuple[dict[str, tuple[np.ndarray, np.ndarray, np.ndarray]], list[str]]:
    """Load train/val/test splits created by `ml/scripts/extract_keypoints.py`."""
    splits_path = data_dir / "splits.json"
    if not splits_path.exists():
        raise FileNotFoundError(f"splits.json not found in {data_dir}")

    splits_raw: dict[str, list[str]] = json.loads(splits_path.read_text(encoding="utf-8"))
    all_labels: set[str] = set()
    loaded_raw: dict[str, list[tuple[np.ndarray, np.ndarray, str]]] = {}

    for split_name in ("train", "val", "test"):
        entries = splits_raw.get(split_name, [])
        items: list[tuple[np.ndarray, np.ndarray, str]] = []
        for rel_path in entries:
            npz_path = data_dir / rel_path
            with np.load(npz_path, allow_pickle=False) as data:
                feat = data["features"].astype(np.float32)
                mask = data["mask"].astype(np.float32)
                label = str(data["label"].item())
            all_labels.add(label)
            items.append((feat, mask, label))
        loaded_raw[split_name] = items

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
    """Compute top-k accuracy safely when num_classes < k."""
    if len(targets) == 0:
        return 0.0
    k_eff = min(k, logits.shape[1])
    topk_preds = np.argsort(logits, axis=1)[:, -k_eff:]
    hits = np.any(topk_preds == targets[:, None], axis=1)
    return float(np.mean(hits))


@torch.no_grad()
def evaluate_model(
    model: nn.Module,
    loader: DataLoader,
    device: torch.device,
    label_names: list[str],
) -> dict[str, Any]:
    """Compute loss, top-1, top-5, macro P/R/F1, confusion matrix, and per-class stats."""
    model.eval()
    criterion = nn.CrossEntropyLoss()
    all_logits: list[np.ndarray] = []
    all_targets: list[np.ndarray] = []
    total_loss = 0.0
    total_count = 0

    for x, mask, y in loader:
        x, mask, y = x.to(device), mask.to(device), y.to(device)
        logits = model(x, mask)
        loss = criterion(logits, y)
        bs = y.size(0)
        total_loss += float(loss.item()) * bs
        total_count += bs
        all_logits.append(logits.cpu().numpy())
        all_targets.append(y.cpu().numpy())

    if total_count == 0:
        return {"loss": 0.0, "top1_accuracy": 0.0, "top5_accuracy": 0.0, "macro_f1": 0.0}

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

    return {
        "loss": total_loss / total_count,
        "top1_accuracy": float(np.mean(preds_np == targets_np)),
        "top5_accuracy": topk_accuracy(logits_np, targets_np, k=5),
        "macro_precision": float(prec),
        "macro_recall": float(rec),
        "macro_f1": float(f1),
        "confusion_matrix": cm,
        "per_class": per_class,
        "num_samples": total_count,
    }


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
    seed: int = 42,
    mode_tag: str = "real",
) -> dict[str, Any]:
    """Train SignBiLSTM with early stopping, save best checkpoint and eval report."""
    set_seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    train_f, train_m, train_y = splits["train"]
    val_f, val_m, val_y = splits["val"]
    test_f, test_m, test_y = splits["test"]

    if len(train_y) == 0:
        raise ValueError("Training split is empty.")

    input_dim = int(train_f.shape[2])
    seq_len = int(train_f.shape[1])
    num_classes = len(label_names)

    train_loader = DataLoader(
        SignSequenceDataset(train_f, train_m, train_y, augment=True),
        batch_size=batch_size,
        shuffle=True,
    )
    val_loader = DataLoader(
        SignSequenceDataset(val_f, val_m, val_y, augment=False),
        batch_size=batch_size,
        shuffle=False,
    )
    test_loader = DataLoader(
        SignSequenceDataset(test_f, test_m, test_y, augment=False),
        batch_size=batch_size,
        shuffle=False,
    )

    model = SignBiLSTM(
        input_dim=input_dim,
        hidden_dim=hidden_dim,
        num_layers=num_layers,
        num_classes=num_classes,
    ).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    criterion = nn.CrossEntropyLoss()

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
            x, mask, y = x.to(device), mask.to(device), y.to(device)
            optimizer.zero_grad()
            logits = model(x, mask)
            loss = criterion(logits, y)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
            optimizer.step()
            bs = y.size(0)
            running_loss += float(loss.item()) * bs
            seen += bs

        train_loss = running_loss / max(seen, 1)
        val_metrics = evaluate_model(model, val_loader, device, label_names)
        score = val_metrics["macro_f1"] if len(val_y) > 0 else -train_loss

        history.append(
            {
                "epoch": epoch,
                "train_loss": train_loss,
                "val_loss": val_metrics["loss"],
                "val_top1": val_metrics["top1_accuracy"],
                "val_macro_f1": val_metrics["macro_f1"],
            }
        )

        if score >= best_score:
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

    # Reload best checkpoint and evaluate on test set
    best_ckpt = torch.load(ckpt_path, map_location=device, weights_only=True)
    model.load_state_dict(best_ckpt["model_state_dict"])
    test_metrics = evaluate_model(model, test_loader, device, label_names)

    # Sample prediction verification
    sample_preds: list[dict[str, Any]] = []
    if len(test_y) > 0:
        model.eval()
        with torch.no_grad():
            sx = torch.from_numpy(test_f[:3]).to(device)
            sm = torch.from_numpy(test_m[:3]).to(device)
            probs = torch.softmax(model(sx, sm), dim=-1).cpu().numpy()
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
    parser.add_argument("--data-dir", type=Path, default=None, help="Directory with splits.json and .npz files.")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_CHECKPOINT_DIR)
    parser.add_argument("--smoke-test", action="store_true", help="Run fast synthetic smoke test.")
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--hidden-dim", type=int, default=64)
    parser.add_argument("--num-layers", type=int, default=2)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--patience", type=int, default=5)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    if args.smoke_test:
        splits, labels = generate_in_memory_smoke_data(seed=args.seed)
        tag = "synthetic_smoke_test"
    elif args.data_dir is not None:
        splits, labels = load_npz_dataset(args.data_dir)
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
        patience=args.patience,
        seed=args.seed,
        mode_tag=tag,
    )
    compact = {k: v for k, v in summary.items() if k not in {"history"}}
    compact["test_metrics"] = {
        k: v for k, v in summary["test_metrics"].items() if k != "per_class"
    }
    print(json.dumps(compact, indent=2))


if __name__ == "__main__":
    main()
