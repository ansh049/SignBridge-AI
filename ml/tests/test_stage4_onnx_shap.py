"""Unit tests for Stage 4 ONNX export and SHAP reliability auditor."""

from pathlib import Path

import numpy as np

from scripts.export_onnx import export_and_validate
from scripts.train_isl_model import generate_in_memory_smoke_data, train_and_evaluate
from scripts.train_shap_auditor import (
    AUDITOR_FEATURES,
    extract_reliability_features,
    train_and_save_auditor,
)


def test_onnx_export_parity_and_latency(tmp_path: Path) -> None:
    ckpt_dir = tmp_path / "ckpt"
    export_dir = tmp_path / "exports"
    splits, labels = generate_in_memory_smoke_data(num_classes=3, samples_per_split=(12, 6, 6))
    train_and_evaluate(
        splits=splits,
        label_names=labels,
        output_dir=ckpt_dir,
        epochs=2,
        batch_size=6,
        hidden_dim=16,
        patience=2,
        seed=1,
        mode_tag="unit_test",
    )
    meta = export_and_validate(
        checkpoint_path=ckpt_dir / "isl_bilstm_best.pt",
        export_dir=export_dir,
        benchmark_runs=10,
        warmup_runs=2,
    )
    assert (export_dir / "isl_model.onnx").exists()
    assert meta["parity_check"]["passed"] is True
    assert meta["cpu_latency_ms"]["p95"] >= 0.0


def test_reliability_feature_vector_order() -> None:
    vec = extract_reliability_features(
        stats={
            "mean_visibility": 0.85,
            "left_hand_visible_ratio": 0.9,
            "right_hand_visible_ratio": 0.8,
            "missing_landmark_ratio": 0.1,
            "mean_hand_displacement": 0.12,
        },
        probs=np.array([0.75, 0.15, 0.10], dtype=np.float32),
        duration_frames=30,
    )
    assert vec.shape == (len(AUDITOR_FEATURES),)
    assert np.isclose(vec[AUDITOR_FEATURES.index("top1_top2_margin")], 0.60, atol=1e-4)
    assert vec[AUDITOR_FEATURES.index("occlusion_indicator")] == 0.0


def test_shap_auditor_saves_artifacts_and_explanation(tmp_path: Path) -> None:
    report = train_and_save_auditor(export_dir=tmp_path, seed=11, n_samples=120)
    assert (tmp_path / "shap_auditor.joblib").exists()
    assert (tmp_path / "shap_auditor_trees.json").exists()
    assert (tmp_path / "shap_auditor_metadata.json").exists()
    assert "test_pr_auc" in report
    assert "brier_score" in report
    assert "ece" in report
    assert len(report["sample_unreliable_explanation"]["top_factors"]) == 3
