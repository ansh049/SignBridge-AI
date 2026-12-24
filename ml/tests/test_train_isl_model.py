"""Unit tests for Stage 3 PyTorch BiLSTM ISL model and training pipeline."""

from pathlib import Path

import numpy as np
import pytest
import torch

from scripts.train_isl_model import (
    FEATURE_DIM,
    SignBiLSTM,
    compute_calibration_metrics,
    generate_in_memory_smoke_data,
    topk_accuracy,
    train_and_evaluate,
    validate_signer_splits,
)


def test_bilstm_forward_shape_and_masking() -> None:
    model = SignBiLSTM(input_dim=FEATURE_DIM, hidden_dim=32, num_layers=2, num_classes=7)
    x = torch.randn(4, 45, FEATURE_DIM)
    mask = torch.ones(4, 45)
    mask[:, 30:] = 0.0
    logits = model(x, mask)
    assert logits.shape == (4, 7)
    assert torch.isfinite(logits).all()


def test_topk_accuracy_clamps_for_small_class_count() -> None:
    logits = np.array([[2.0, 0.1, 0.5], [0.1, 3.0, 0.2]])
    targets = np.array([0, 1])
    assert topk_accuracy(logits, targets, k=5) == 1.0


def test_smoke_training_saves_checkpoint_and_metrics(tmp_path: Path) -> None:
    splits, labels = generate_in_memory_smoke_data(num_classes=4, samples_per_split=(16, 8, 8))
    summary = train_and_evaluate(
        splits=splits,
        label_names=labels,
        output_dir=tmp_path,
        epochs=4,
        batch_size=8,
        hidden_dim=32,
        patience=3,
        seed=7,
        mode_tag="unit_test_smoke",
    )
    assert (tmp_path / "isl_bilstm_best.pt").exists()
    assert (tmp_path / "label_map.json").exists()
    assert (tmp_path / "eval_metrics.json").exists()
    assert len(summary["sample_predictions"]) == 3
    assert summary["test_metrics"]["num_samples"] == 8


def test_validate_signer_splits_detects_overlap() -> None:
    splits = {
        "train": {"S01", "S02"},
        "val": {"S02", "S03"},
        "test": {"S04"},
    }
    warnings = validate_signer_splits(splits, strict=False)
    assert len(warnings) == 1
    assert "S02" in warnings[0]
    with pytest.raises(ValueError, match="Signer-independent"):
        validate_signer_splits(splits, strict=True)


def test_compute_calibration_metrics_range() -> None:
    logits = np.array([[5.0, -1.0, -1.0], [-1.0, 5.0, -1.0]])
    targets = np.array([0, 1])
    cal = compute_calibration_metrics(logits, targets)
    assert 0.0 <= cal["ece"] <= 0.1
    assert 0.0 <= cal["brier_score"] <= 0.1
