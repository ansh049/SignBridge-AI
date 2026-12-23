"""Train SHAP-explainable prediction reliability auditor for SignBridge AI.

IMPORTANT DISTINCTION:
  - The neural network (BiLSTM / ONNX) predicts the ISL sign class.
  - This separate Scikit-Learn classifier predicts whether a prediction is
    likely to be UNRELIABLE (label=1) based on sequence-quality and margin
    features. SHAP TreeExplainer explains THIS reliability model—never falsely
    claiming to explain every internal neural-network weight.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import shap
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report, roc_auc_score
from sklearn.model_selection import train_test_split

ML_DIR = Path(__file__).resolve().parents[1]
DEFAULT_EXPORT_DIR = ML_DIR / "exports"

AUDITOR_FEATURES: tuple[str, ...] = (
    "mean_visibility",
    "hand_visibility_pct",
    "missing_landmark_pct",
    "inter_frame_displacement",
    "motion_velocity",
    "sign_duration",
    "top1_prob",
    "top2_prob",
    "top1_top2_margin",
    "occlusion_indicator",
)


def extract_reliability_features(
    stats: dict[str, float],
    probs: np.ndarray,
    duration_frames: int,
) -> np.ndarray:
    """Build a single ordered reliability feature vector matching AUDITOR_FEATURES."""
    sorted_probs = np.sort(np.asarray(probs, dtype=np.float32))[::-1]
    top1 = float(sorted_probs[0]) if len(sorted_probs) > 0 else 0.0
    top2 = float(sorted_probs[1]) if len(sorted_probs) > 1 else 0.0
    margin = top1 - top2

    mean_vis = float(stats.get("mean_visibility", 0.0))
    l_vis = float(stats.get("left_hand_visible_ratio", 0.0))
    r_vis = float(stats.get("right_hand_visible_ratio", 0.0))
    hand_vis_pct = 0.5 * (l_vis + r_vis)
    missing_pct = float(stats.get("missing_landmark_ratio", 1.0))
    disp = float(stats.get("mean_hand_displacement", 0.0))
    dur = float(max(duration_frames, 1))
    velocity = disp / (dur / 30.0)
    occlusion = 1.0 if (l_vis < 0.4 or r_vis < 0.4 or missing_pct > 0.35) else 0.0

    return np.array(
        [
            mean_vis,
            hand_vis_pct,
            missing_pct,
            disp,
            velocity,
            dur,
            top1,
            top2,
            margin,
            occlusion,
        ],
        dtype=np.float32,
    )


def generate_synthetic_auditor_dataset(
    n_samples: int = 400,
    seed: int = 42,
) -> tuple[np.ndarray, np.ndarray]:
    """Generate realistic synthetic quality + error-label samples for smoke testing.

    Labels reflect simulated held-out error outcomes driven by occlusion, low
    visibility, very short duration, and ambiguous top-1/top-2 margins—NOT model
    confidence alone.
    """
    rng = np.random.default_rng(seed)
    half = n_samples // 2

    # Reliable samples (class 0)
    vis_ok = rng.uniform(0.75, 0.99, half)
    hand_ok = rng.uniform(0.75, 1.0, half)
    miss_ok = rng.uniform(0.0, 0.15, half)
    disp_ok = rng.uniform(0.04, 0.22, half)
    dur_ok = rng.uniform(25, 55, half)
    vel_ok = disp_ok / (dur_ok / 30.0)
    top1_ok = rng.uniform(0.68, 0.98, half)
    top2_ok = rng.uniform(0.01, 0.22, half)
    margin_ok = np.clip(top1_ok - top2_ok, 0.0, 1.0)
    occ_ok = np.zeros(half)

    x_ok = np.column_stack(
        [vis_ok, hand_ok, miss_ok, disp_ok, vel_ok, dur_ok, top1_ok, top2_ok, margin_ok, occ_ok]
    )
    y_ok = np.zeros(half, dtype=np.int64)

    # Unreliable samples (class 1)
    vis_bad = rng.uniform(0.15, 0.65, n_samples - half)
    hand_bad = rng.uniform(0.05, 0.55, n_samples - half)
    miss_bad = rng.uniform(0.28, 0.85, n_samples - half)
    disp_bad = rng.uniform(0.0, 0.45, n_samples - half)
    dur_bad = rng.uniform(5, 28, n_samples - half)
    vel_bad = disp_bad / (dur_bad / 30.0)
    top1_bad = rng.uniform(0.22, 0.58, n_samples - half)
    top2_bad = np.clip(top1_bad - rng.uniform(0.01, 0.15, n_samples - half), 0.0, 1.0)
    margin_bad = top1_bad - top2_bad
    occ_bad = (rng.uniform(0.0, 1.0, n_samples - half) > 0.2).astype(np.float64)

    x_bad = np.column_stack(
        [vis_bad, hand_bad, miss_bad, disp_bad, vel_bad, dur_bad, top1_bad, top2_bad, margin_bad, occ_bad]
    )
    y_bad = np.ones(n_samples - half, dtype=np.int64)

    x = np.vstack([x_ok, x_bad]).astype(np.float32)
    y = np.concatenate([y_ok, y_bad])
    return x, y


def explain_single_prediction(
    explainer: shap.TreeExplainer,
    feature_vec: np.ndarray,
    top_k: int = 3,
) -> dict[str, Any]:
    """Compute SHAP contributions for class=1 (unreliable) on one feature vector."""
    x_2d = feature_vec.reshape(1, -1)
    shap_values = explainer.shap_values(x_2d)

    # Support both SHAP output shapes: list[class_arr] and ndarray (n, feat, classes)
    if isinstance(shap_values, list):
        contrib = np.asarray(shap_values[1][0], dtype=np.float64)
    elif shap_values.ndim == 3:
        contrib = np.asarray(shap_values[0, :, 1], dtype=np.float64)
    else:
        contrib = np.asarray(shap_values[0], dtype=np.float64)

    pairs = [
        {"feature": name, "value": round(float(feature_vec[i]), 4), "shap_impact": round(float(contrib[i]), 4)}
        for i, name in enumerate(AUDITOR_FEATURES)
    ]
    pairs_sorted = sorted(pairs, key=lambda d: abs(d["shap_impact"]), reverse=True)
    return {
        "top_factors": pairs_sorted[:top_k],
        "all_factors": pairs,
    }


def train_and_save_auditor(
    export_dir: Path,
    seed: int = 42,
    n_samples: int = 400,
) -> dict[str, Any]:
    """Train RandomForest reliability auditor, evaluate, generate SHAP sample, save."""
    x, y = generate_synthetic_auditor_dataset(n_samples=n_samples, seed=seed)
    x_train, x_test, y_train, y_test = train_test_split(
        x, y, test_size=0.25, random_state=seed, stratify=y
    )

    clf = RandomForestClassifier(
        n_estimators=100,
        max_depth=6,
        random_state=seed,
    )
    clf.fit(x_train, y_train)

    preds = clf.predict(x_test)
    probs = clf.predict_proba(x_test)[:, 1]
    acc = float(accuracy_score(y_test, preds))
    auc = float(roc_auc_score(y_test, probs))
    report_dict = classification_report(
        y_test, preds, target_names=["reliable", "unreliable"], output_dict=True
    )

    explainer = shap.TreeExplainer(clf)
    unreliable_idx = int(np.argmax(probs))
    sample_explanation = explain_single_prediction(explainer, x_test[unreliable_idx], top_k=3)

    export_dir.mkdir(parents=True, exist_ok=True)
    auditor_path = export_dir / "shap_auditor.joblib"
    meta_path = export_dir / "shap_auditor_metadata.json"
    report_path = export_dir / "shap_auditor_report.json"

    joblib.dump(clf, auditor_path)

    metadata = {
        "model_path": str(auditor_path),
        "feature_order": list(AUDITOR_FEATURES),
        "target_label": "is_unreliable (0=reliable, 1=unreliable)",
        "unreliable_threshold": 0.5,
        "classifier": "RandomForestClassifier(n_estimators=100, max_depth=6)",
        "explainer": "shap.TreeExplainer",
        "mode": "synthetic_smoke_auditor",
        "disclaimer": (
            "Trained on synthetic quality/error data to validate the SHAP auditing pipeline. "
            "Retrain on held-out real INCLUDE-50 model predictions before production claims."
        ),
    }
    meta_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    eval_report = {
        **metadata,
        "test_accuracy": round(acc, 4),
        "test_roc_auc": round(auc, 4),
        "classification_report": report_dict,
        "sample_unreliable_explanation": {
            "unreliable_probability": round(float(probs[unreliable_idx]), 4),
            **sample_explanation,
        },
    }
    report_path.write_text(json.dumps(eval_report, indent=2), encoding="utf-8")
    return eval_report


def main() -> None:
    parser = argparse.ArgumentParser(description="Train SHAP-based ISL reliability auditor.")
    parser.add_argument("--export-dir", type=Path, default=DEFAULT_EXPORT_DIR)
    parser.add_argument("--samples", type=int, default=400)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    report = train_and_save_auditor(
        export_dir=args.export_dir,
        seed=args.seed,
        n_samples=args.samples,
    )
    compact = {
        k: v
        for k, v in report.items()
        if k != "classification_report"
    }
    compact["sample_unreliable_explanation"] = {
        "unreliable_probability": report["sample_unreliable_explanation"]["unreliable_probability"],
        "top_factors": report["sample_unreliable_explanation"]["top_factors"],
    }
    print(json.dumps(compact, indent=2))


if __name__ == "__main__":
    main()
