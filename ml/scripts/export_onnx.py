"""Export trained SignBiLSTM PyTorch checkpoint to ONNX and benchmark inference (GPU or CPU).

Steps performed:
  1. Load best PyTorch checkpoint and architecture config onto the selected device.
  2. Export to ONNX with dynamic batch size (`features`, `mask` -> `logits`).
  3. Validate ONNX Runtime output matches PyTorch output within tolerance.
  4. Benchmark inference latency (mean, p50, p95, p99 ms) against <100 ms target.
  5. Save `isl_model.onnx`, `label_map.json`, and `model_metadata.json`.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import onnx
import onnxruntime as ort
import torch

ML_DIR = Path(__file__).resolve().parents[1]
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from scripts.train_isl_model import SignBiLSTM  # noqa: E402

REPO_ROOT = ML_DIR.parent
DEFAULT_CHECKPOINT = ML_DIR / "checkpoints" / "smoke_test" / "isl_bilstm_best.pt"
DEFAULT_EXPORT_DIR = ML_DIR / "exports"


def export_and_validate(
    checkpoint_path: Path,
    export_dir: Path,
    opset: int = 17,
    benchmark_runs: int = 100,
    warmup_runs: int = 10,
    tolerance: float = 1e-4,
    device_pref: str = "auto",
) -> dict[str, Any]:
    """Export checkpoint to ONNX, verify numeric parity, and benchmark GPU/CPU latency."""
    if not checkpoint_path.exists():
        raise FileNotFoundError(f"Checkpoint not found: {checkpoint_path}")

    pref = device_pref.lower()
    if pref == "cuda":
        if not torch.cuda.is_available():
            raise RuntimeError(
                "CUDA GPU requested (--device cuda) but torch.cuda.is_available() is False. "
                "In Google Colab, switch to Runtime -> Change runtime type -> T4 GPU."
            )
        device = torch.device("cuda")
    elif pref == "cpu":
        device = torch.device("cpu")
    else:
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    ckpt = torch.load(checkpoint_path, map_location=device, weights_only=True)
    cfg = ckpt["config"]
    label_names: list[str] = ckpt["label_names"]

    model = SignBiLSTM(
        input_dim=cfg["input_dim"],
        hidden_dim=cfg["hidden_dim"],
        num_layers=cfg["num_layers"],
        num_classes=cfg["num_classes"],
    ).to(device)
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()

    export_dir.mkdir(parents=True, exist_ok=True)
    onnx_path = export_dir / "isl_model.onnx"
    label_map_path = export_dir / "label_map.json"
    meta_path = export_dir / "model_metadata.json"

    seq_len = int(cfg["seq_len"])
    input_dim = int(cfg["input_dim"])
    dummy_features = torch.randn(1, seq_len, input_dim, dtype=torch.float32, device=device)
    dummy_mask = torch.ones(1, seq_len, dtype=torch.float32, device=device)

    torch.onnx.export(
        model,
        (dummy_features, dummy_mask),
        str(onnx_path),
        input_names=["features", "mask"],
        output_names=["logits"],
        dynamic_axes={
            "features": {0: "batch_size"},
            "mask": {0: "batch_size"},
            "logits": {0: "batch_size"},
        },
        opset_version=opset,
        dynamo=False,
    )

    # Validate ONNX graph structure
    onnx_model = onnx.load(str(onnx_path))
    onnx.checker.check_model(onnx_model)

    available_providers = ort.get_available_providers()
    if device.type == "cuda" and "CUDAExecutionProvider" in available_providers:
        providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
    else:
        providers = ["CPUExecutionProvider"]

    # Numerical parity check vs PyTorch (batch=1 and batch=4)
    session = ort.InferenceSession(str(onnx_path), providers=providers)
    active_providers = session.get_providers()
    max_abs_diff = 0.0
    for batch_size in (1, 4):
        test_x = torch.randn(batch_size, seq_len, input_dim, dtype=torch.float32, device=device)
        test_m = torch.ones(batch_size, seq_len, dtype=torch.float32, device=device)
        if batch_size > 1:
            test_m[:, seq_len // 2 :] = 0.0
        with torch.no_grad():
            pt_out = model(test_x, test_m).cpu().numpy()
        ort_out = session.run(
            ["logits"],
            {"features": test_x.cpu().numpy(), "mask": test_m.cpu().numpy()},
        )[0]
        diff = float(np.max(np.abs(pt_out - ort_out)))
        max_abs_diff = max(max_abs_diff, diff)

    parity_ok = max_abs_diff <= tolerance

    # Inference latency benchmark (batch=1 sliding window)
    bench_x = np.random.randn(1, seq_len, input_dim).astype(np.float32)
    bench_m = np.ones((1, seq_len), dtype=np.float32)
    for _ in range(warmup_runs):
        session.run(["logits"], {"features": bench_x, "mask": bench_m})

    latencies_ms: list[float] = []
    for _ in range(benchmark_runs):
        t0 = time.perf_counter()
        session.run(["logits"], {"features": bench_x, "mask": bench_m})
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)

    lat_arr = np.array(latencies_ms, dtype=np.float64)
    p50 = float(np.percentile(lat_arr, 50))
    p95 = float(np.percentile(lat_arr, 95))
    p99 = float(np.percentile(lat_arr, 99))
    mean_ms = float(np.mean(lat_arr))

    label_map = {str(i): name for i, name in enumerate(label_names)}
    label_map_path.write_text(json.dumps(label_map, indent=2), encoding="utf-8")

    latency_stats = {
        "providers": active_providers,
        "warmup_runs": warmup_runs,
        "benchmark_runs": benchmark_runs,
        "mean": round(mean_ms, 3),
        "p50": round(p50, 3),
        "p95": round(p95, 3),
        "p99": round(p99, 3),
        "under_100ms_target": bool(p95 < 100.0),
    }

    metadata = {
        "source_checkpoint": str(checkpoint_path),
        "onnx_path": str(onnx_path),
        "onnx_size_kb": round(onnx_path.stat().st_size / 1024.0, 2),
        "opset_version": opset,
        "device": str(device),
        "ort_providers": active_providers,
        "input_spec": {
            "features": ["batch_size", seq_len, input_dim],
            "mask": ["batch_size", seq_len],
        },
        "output_spec": {
            "logits": ["batch_size", len(label_names)],
        },
        "num_classes": len(label_names),
        "parity_check": {
            "max_abs_diff": max_abs_diff,
            "tolerance": tolerance,
            "passed": parity_ok,
        },
        "latency_ms": latency_stats,
        "cpu_latency_ms": latency_stats,
    }
    meta_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return metadata


def main() -> None:
    parser = argparse.ArgumentParser(description="Export ISL BiLSTM model to ONNX.")
    parser.add_argument("--checkpoint", type=Path, default=DEFAULT_CHECKPOINT)
    parser.add_argument("--export-dir", type=Path, default=DEFAULT_EXPORT_DIR)
    parser.add_argument("--opset", type=int, default=17)
    parser.add_argument("--benchmark-runs", type=int, default=100)
    parser.add_argument("--device", choices=["auto", "cuda", "cpu"], default="auto")
    args = parser.parse_args()

    meta = export_and_validate(
        checkpoint_path=args.checkpoint,
        export_dir=args.export_dir,
        opset=args.opset,
        benchmark_runs=args.benchmark_runs,
        device_pref=args.device,
    )
    print(json.dumps(meta, indent=2))
    if not meta["parity_check"]["passed"]:
        raise SystemExit("ONNX vs PyTorch parity check failed!")


if __name__ == "__main__":
    main()
