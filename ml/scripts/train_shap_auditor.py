"""Train SHAP-explainable prediction reliability auditor for SignBridge AI.

Upgrades included:
  - Real held-out error training via `--predictions-jsonl <path>` (preferred over synthetic).
  - Calibration metrics (Brier score, ECE, PR-AUC) + optimal threshold selection.
  - Safe, pickle-free JSON tree ensemble export (`shap_auditor_trees.json`) so production
    serving never executes pickle/joblib deserialization.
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
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    classification_report,
    precision_recall_curve,
    roc_auc_score,
)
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

    mean_vis = float(stats.get("pose_mean_visibility", stats.get("mean_visibility", 0.0)))
    l_vis = float(stats.get("left_hand_visible_ratio", 0.0))
    r_vis = float(stats.get("right_hand_visible_ratio", 0.0))
    hand_vis_pct = float(stats.get("hand_presence_ratio", 0.5 * (l_vis + r_vis)))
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


def load_real_auditor_dataset(jsonl_path: Path) -> tuple[np.ndarray, np.ndarray]:
    """Load real held-out model prediction records for error-prediction training.

    Each JSONL line must contain: `stats` (dict), `probs` (list[float]),
    `duration_frames` (int), and `is_error` (bool/0/1).
    """
    rows_x: list[np.ndarray] = []
    rows_y: list[int] = []
    for line in jsonl_path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        item = json.loads(line)
        vec = extract_reliability_features(
            stats=item["stats"],
            probs=np.asarray(item["probs"], dtype=np.float32),
            duration_frames=int(item["duration_frames"]),
        )
        rows_x.append(vec)
        rows_y.append(1 if item["is_error"] else 0)
    if len(rows_y) < 20:
        raise ValueError("Need at least 20 real held-out records to train the reliability auditor.")
    return np.stack(rows_x, axis=0), np.asarray(rows_y, dtype=np.int64)


def generate_synthetic_auditor_dataset(
    n_samples: int = 400,
    seed: int = 42,
) -> tuple[np.ndarray, np.ndarray]:
    """Generate overlapping synthetic quality/error samples for smoke testing."""
    rng = np.random.default_rng(seed)
    half = n_samples // 2

    vis_ok = rng.uniform(0.65, 0.99, half)
    hand_ok = rng.uniform(0.65, 1.0, half)
    miss_ok = rng.uniform(0.0, 0.25, half)
    disp_ok = rng.uniform(0.03, 0.25, half)
    dur_ok = rng.uniform(20, 55, half)
    vel_ok = disp_ok / (dur_ok / 30.0)
    top1_ok = rng.uniform(0.55, 0.98, half)
    top2_ok = rng.uniform(0.01, 0.28, half)
    margin_ok = np.clip(top1_ok - top2_ok, 0.0, 1.0)
    occ_ok = (rng.uniform(0.0, 1.0, half) > 0.92).astype(np.float64)

    x_ok = np.column_stack(
        [vis_ok, hand_ok, miss_ok, disp_ok, vel_ok, dur_ok, top1_ok, top2_ok, margin_ok, occ_ok]
    )
    y_ok = np.zeros(half, dtype=np.int64)

    vis_bad = rng.uniform(0.15, 0.72, n_samples - half)
    hand_bad = rng.uniform(0.05, 0.68, n_samples - half)
    miss_bad = rng.uniform(0.20, 0.85, n_samples - half)
    disp_bad = rng.uniform(0.0, 0.45, n_samples - half)
    dur_bad = rng.uniform(5, 32, n_samples - half)
    vel_bad = disp_bad / (dur_bad / 30.0)
    top1_bad = rng.uniform(0.22, 0.65, n_samples - half)
    top2_bad = np.clip(top1_bad - rng.uniform(0.01, 0.20, n_samples - half), 0.0, 1.0)
    margin_bad = top1_bad - top2_bad
    occ_bad = (rng.uniform(0.0, 1.0, n_samples - half) > 0.25).astype(np.float64)

    x_bad = np.column_stack(
        [vis_bad, hand_bad, miss_bad, disp_bad, vel_bad, dur_bad, top1_bad, top2_bad, margin_bad, occ_bad]
    )
    y_bad = np.ones(n_samples - half, dtype=np.int64)

    x = np.vstack([x_ok, x_bad]).astype(np.float32)
    y = np.concatenate([y_ok, y_bad])
    return x, y


def export_forest_to_json(clf: RandomForestClassifier, feature_names: tuple[str, ...]) -> dict[str, Any]:
    """Serialize a scikit-learn RandomForest into a safe, pickle-free JSON tree representation."""
    trees: list[dict[str, Any]] = []
    for est in clf.estimators_:
        tr = est.tree_
        probs = []
        for val in tr.value[:, 0, :]:
            total = float(np.sum(val))
            probs.append(float(val[1] / total) if total > 0 else 0.0)
        trees.append(
            {
                "children_left": tr.children_left.tolist(),
                "children_right": tr.children_right.tolist(),
                "feature": tr.feature.tolist(),
                "threshold": [round(float(v), 6) for v in tr.threshold.tolist()],
                "unreliable_prob": [round(p, 6) for p in probs],
            }
        )
    return {
        "format": "signbridge_rf_json_v1",
        "feature_order": list(feature_names),
        "n_trees": len(trees),
        "trees": trees,
    }


def _compute_binary_ece(y_true: np.ndarray, probs: np.ndarray, n_bins: int = 10) -> float:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    for i in range(n_bins):
        mask = (probs >= bins[i]) & (probs < bins[i + 1] if i < n_bins - 1 else probs <= bins[i + 1])
        if np.any(mask):
            ece += (np.sum(mask) / len(y_true)) * abs(float(np.mean(y_true[mask])) - float(np.mean(probs[mask])))
    return float(ece)


def explain_single_prediction(
    explainer: shap.TreeExplainer,
    feature_vec: np.ndarray,
    top_k: int = 3,
) -> dict[str, Any]:
    x_2d = feature_vec.reshape(1, -1)
    shap_values = explainer.shap_values(x_2d)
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
    return {"top_factors": pairs_sorted[:top_k], "all_factors": pairs}


def train_and_save_auditor(
    export_dir: Path,
    seed: int = 42,
    n_samples: int = 400,
    predictions_jsonl: Path | None = None,
) -> dict[str, Any]:
    """Train RandomForest reliability auditor, calibrate threshold, and save safe JSON + joblib."""
    if predictions_jsonl is not None:
        x, y = load_real_auditor_dataset(predictions_jsonl)
        mode = "real_heldout_errors"
    else:
        x, y = generate_synthetic_auditor_dataset(n_samples=n_samples, seed=seed)
        mode = "synthetic_smoke_auditor"

    unique_classes, counts = np.unique(y, return_counts=True)
    if len(unique_classes) < 2:
        raise ValueError(
            f"Reliability auditor requires both reliable (0) and unreliable (1) examples, "
            f"but found only class {unique_classes.tolist()} (counts={counts.tolist()}). "
            "Check that your ISL dataset has >=2 sign classes (e.g. pull the updated extract_keypoints.py) "
            "or run train_shap_auditor.py without --predictions-jsonl for a synthetic smoke export."
        )

    stratify_y = y if int(np.min(counts)) >= 2 else None
    x_train, x_test, y_train, y_test = train_test_split(
        x, y, test_size=0.25, random_state=seed, stratify=stratify_y
    )

    clf = RandomForestClassifier(
        n_estimators=100,
        max_depth=6,
        class_weight="balanced",
        random_state=seed,
    )
    clf.fit(x_train, y_train)

    proba_all = clf.predict_proba(x_test)
    if proba_all.shape[1] < 2:
        pos_class = int(clf.classes_[0])
        probs = np.ones(len(x_test), dtype=np.float64) if pos_class == 1 else np.zeros(len(x_test), dtype=np.float64)
    else:
        probs = proba_all[:, 1]

    prec, rec, thresholds = precision_recall_curve(y_test, probs)
    f1s = (2 * prec[:-1] * rec[:-1]) / np.maximum(prec[:-1] + rec[:-1], 1e-9)
    best_threshold = float(thresholds[int(np.argmax(f1s))]) if len(thresholds) > 0 else 0.5
    preds = (probs >= best_threshold).astype(np.int64)

    acc = float(accuracy_score(y_test, preds))
    if len(np.unique(y_test)) >= 2:
        auc = float(roc_auc_score(y_test, probs))
        pr_auc = float(average_precision_score(y_test, probs))
    else:
        auc = 0.0
        pr_auc = 0.0
    brier = float(brier_score_loss(y_test, probs))
    ece = _compute_binary_ece(y_test, probs)
    report_dict = classification_report(
        y_test,
        preds,
        labels=[0, 1],
        target_names=["reliable", "unreliable"],
        output_dict=True,
        zero_division=0,
    )

    explainer = shap.TreeExplainer(clf)
    unreliable_idx = int(np.argmax(probs))
    sample_explanation = explain_single_prediction(explainer, x_test[unreliable_idx], top_k=3)

    export_dir.mkdir(parents=True, exist_ok=True)
    auditor_path = export_dir / "shap_auditor.joblib"
    json_trees_path = export_dir / "shap_auditor_trees.json"
    meta_path = export_dir / "shap_auditor_metadata.json"
    report_path = export_dir / "shap_auditor_report.json"

    # Safe pickle-free tree ensemble (preferred at runtime)
    forest_json = export_forest_to_json(clf, AUDITOR_FEATURES)
    json_trees_path.write_text(json.dumps(forest_json), encoding="utf-8")

    # Legacy artifact kept for offline SHAP TreeExplainer notebooks/tests
    joblib.dump(clf, auditor_path)

    metadata = {
        "model_path": str(auditor_path),
        "safe_json_trees_path": str(json_trees_path),
        "feature_order": list(AUDITOR_FEATURES),
        "target_label": "is_unreliable (0=reliable, 1=unreliable)",
        "unreliable_threshold": round(best_threshold, 4),
        "classifier": "RandomForestClassifier(n_estimators=100, max_depth=6, class_weight='balanced')",
        "explainer": "shap.TreeExplainer / safe_json_tree_attribution",
        "mode": mode,
        "disclaimer": (
            "Trained on synthetic overlapping quality/error data to validate the auditing pipeline. "
            "Pass --predictions-jsonl with held-out real INCLUDE-50 errors before production claims."
            if mode != "real_heldout_errors"
            else "Trained on real held-out validation prediction errors."
        ),
    }
    meta_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    eval_report = {
        **metadata,
        "test_accuracy": round(acc, 4),
        "test_roc_auc": round(auc, 4),
        "test_pr_auc": round(pr_auc, 4),
        "brier_score": round(brier, 4),
        "ece": round(ece, 4),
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
    parser.add_argument("--predictions-jsonl", type=Path, default=None)
    parser.add_argument("--samples", type=int, default=400)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    report = train_and_save_auditor(
        export_dir=args.export_dir,
        seed=args.seed,
        n_samples=args.samples,
        predictions_jsonl=args.predictions_jsonl,
    )
    compact = {k: v for k, v in report.items() if k != "classification_report"}
    compact["sample_unreliable_explanation"] = {
        "unreliable_probability": report["sample_unreliable_explanation"]["unreliable_probability"],
        "top_factors": report["sample_unreliable_explanation"]["top_factors"],
    }
    print(json.dumps(compact, indent=2))


if __name__ == "__main__":
    main()
