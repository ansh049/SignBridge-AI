"""SHAP-explainable prediction reliability auditing service (pickle-free JSON trees preferred)."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import numpy as np

from app.core.config import get_settings

logger = logging.getLogger("signbridge.shap_explainer")

DEFAULT_AUDITOR_FEATURES: tuple[str, ...] = (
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

FEATURE_LABELS: dict[str, str] = {
    "mean_visibility": "overall pose landmark visibility",
    "hand_visibility_pct": "hand presence ratio",
    "missing_landmark_pct": "missing landmark percentage",
    "inter_frame_displacement": "hand movement displacement",
    "motion_velocity": "motion velocity",
    "sign_duration": "sign duration",
    "top1_prob": "top prediction probability",
    "top2_prob": "runner-up probability",
    "top1_top2_margin": "margin between top two candidate signs",
    "occlusion_indicator": "hand occlusion indicator",
}


def _evaluate_json_forest_with_paths(
    trees: list[dict[str, Any]],
    feature_vec: np.ndarray,
    n_features: int,
) -> tuple[float, np.ndarray]:
    """Traverse serialized decision trees safely (no pickle) and return prob + Saabas contributions."""
    if not trees:
        return 0.5, np.zeros(n_features, dtype=np.float64)

    total_prob = 0.0
    contributions = np.zeros(n_features, dtype=np.float64)

    for tree in trees:
        left = tree["children_left"]
        right = tree["children_right"]
        feat = tree["feature"]
        thresh = tree["threshold"]
        probs = tree["unreliable_prob"]

        node = 0
        while left[node] != -1 and right[node] != -1:
            f_idx = int(feat[node])
            child = int(left[node]) if float(feature_vec[f_idx]) <= float(thresh[node]) else int(right[node])
            delta = float(probs[child]) - float(probs[node])
            if 0 <= f_idx < n_features:
                contributions[f_idx] += delta
            node = child
        total_prob += float(probs[node])

    n_trees = float(len(trees))
    return total_prob / n_trees, contributions / n_trees


class ShapReliabilityService:
    """Scores ISL prediction reliability using safe JSON decision trees (or calibrated fallback)."""

    def __init__(self, auditor_path: Path | None = None) -> None:
        settings = get_settings()
        self.auditor_path = Path(auditor_path or settings.shap_auditor_path)
        self.json_trees: list[dict[str, Any]] | None = None
        self.feature_order: list[str] = list(DEFAULT_AUDITOR_FEATURES)
        self.threshold: float = 0.5
        self.loaded = False
        self.source = "heuristic_fallback"
        self._try_load()

    def _resolve(self, p: Path) -> Path:
        if p.is_absolute():
            return p
        backend_root = Path(__file__).resolve().parents[2]
        return (backend_root / p).resolve()

    def _try_load(self) -> None:
        resolved = self._resolve(self.auditor_path)
        meta_path = resolved.parent / "shap_auditor_metadata.json"
        if meta_path.exists():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                self.feature_order = list(meta.get("feature_order", list(DEFAULT_AUDITOR_FEATURES)))
                self.threshold = float(meta.get("unreliable_threshold", 0.5))
            except Exception as exc:  # noqa: BLE001
                logger.warning("Failed to parse SHAP metadata: %s", exc)

        # Preferred: safe pickle-free JSON tree ensemble
        json_path = resolved.parent / "shap_auditor_trees.json"
        if resolved.suffix == ".json" and resolved.exists():
            json_path = resolved

        if json_path.exists():
            try:
                data = json.loads(json_path.read_text(encoding="utf-8"))
                if data.get("format") == "signbridge_rf_json_v1" and isinstance(data.get("trees"), list):
                    self.json_trees = data["trees"]
                    if isinstance(data.get("feature_order"), list):
                        self.feature_order = list(data["feature_order"])
                    self.loaded = True
                    self.source = "safe_json_tree_explainer"
                    logger.info("Loaded safe JSON reliability trees from %s (%d trees)", json_path, len(self.json_trees))
                    return
            except Exception as exc:  # noqa: BLE001
                logger.warning("Failed to load safe JSON reliability trees: %s", exc)

        logger.warning(
            "Safe JSON reliability trees not found at %s; using calibrated heuristic fallback "
            "(skipping unsafe pickle/joblib deserialization).",
            json_path,
        )

    def _build_feature_vector(
        self,
        stats: dict[str, float],
        probs: np.ndarray,
        duration_frames: int,
    ) -> np.ndarray:
        sorted_probs = np.sort(np.asarray(probs, dtype=np.float32))[::-1]
        top1 = float(sorted_probs[0]) if len(sorted_probs) > 0 else 0.0
        top2 = float(sorted_probs[1]) if len(sorted_probs) > 1 else 0.0
        margin = top1 - top2

        # Prefer real pose visibility over hand-padded default values.
        mean_vis = float(stats.get("pose_mean_visibility", stats.get("mean_visibility", 0.0)))
        l_vis = float(stats.get("left_hand_visible_ratio", 0.0))
        r_vis = float(stats.get("right_hand_visible_ratio", 0.0))
        hand_vis_pct = float(stats.get("hand_presence_ratio", 0.5 * (l_vis + r_vis)))
        missing_pct = float(stats.get("missing_landmark_ratio", 1.0))
        disp = float(stats.get("mean_hand_displacement", 0.0))
        dur = float(max(duration_frames, 1))
        velocity = disp / (dur / 30.0)
        occlusion = 1.0 if (l_vis < 0.4 or r_vis < 0.4 or missing_pct > 0.35) else 0.0

        values = {
            "mean_visibility": mean_vis,
            "hand_visibility_pct": hand_vis_pct,
            "missing_landmark_pct": missing_pct,
            "inter_frame_displacement": disp,
            "motion_velocity": velocity,
            "sign_duration": dur,
            "top1_prob": top1,
            "top2_prob": top2,
            "top1_top2_margin": margin,
            "occlusion_indicator": occlusion,
        }
        return np.array([values.get(name, 0.0) for name in self.feature_order], dtype=np.float32)

    def audit(
        self,
        stats: dict[str, float],
        probs: np.ndarray,
        duration_frames: int,
        is_valid: bool,
    ) -> dict[str, Any]:
        """Score prediction reliability and return feature-level attributions."""
        if not is_valid:
            return {
                "reliability_status": "uncertain",
                "unreliable_probability": 1.0,
                "repeat_recommended": True,
                "explanation": "Prediction flagged as uncertain because no valid hand or pose landmarks were detected. Please repeat the sign inside the camera frame.",
                "top_factors": [
                    {"feature": "hand_visibility_pct", "value": 0.0, "shap_impact": 0.45},
                    {"feature": "missing_landmark_pct", "value": 1.0, "shap_impact": 0.35},
                ],
                "auditor_source": "validity_gate",
            }

        feat_vec = self._build_feature_vector(stats, probs, duration_frames)

        if self.loaded and self.json_trees is not None:
            unreliable_prob, contrib = _evaluate_json_forest_with_paths(
                self.json_trees, feat_vec, len(self.feature_order)
            )
            source = self.source
        else:
            # Transparent heuristic fallback with meaningful feature attributions.
            val_map = {name: float(feat_vec[i]) for i, name in enumerate(self.feature_order)}
            margin_impact = 0.25 if val_map.get("top1_top2_margin", 0.0) < 0.2 else -0.15
            occ_impact = 0.30 if val_map.get("occlusion_indicator", 0.0) > 0.5 else -0.12
            vis_impact = 0.20 if val_map.get("hand_visibility_pct", 0.0) < 0.6 else -0.10
            raw_score = 0.42 + margin_impact + occ_impact + vis_impact
            unreliable_prob = float(np.clip(raw_score, 0.05, 0.95))
            contrib = np.zeros(len(self.feature_order), dtype=np.float64)
            for name, impact in (
                ("top1_top2_margin", margin_impact),
                ("occlusion_indicator", occ_impact),
                ("hand_visibility_pct", vis_impact),
            ):
                if name in self.feature_order:
                    contrib[self.feature_order.index(name)] = impact
            source = "heuristic_fallback"

        is_uncertain = unreliable_prob >= self.threshold
        factors = [
            {
                "feature": name,
                "value": round(float(feat_vec[i]), 4),
                "shap_impact": round(float(contrib[i]), 4),
            }
            for i, name in enumerate(self.feature_order)
        ]
        top_factors = sorted(factors, key=lambda d: abs(d["shap_impact"]), reverse=True)[:3]

        if is_uncertain:
            reasons = [FEATURE_LABELS.get(f["feature"], f["feature"]) for f in top_factors[:2]]
            explanation = (
                f"Prediction flagged as uncertain primarily due to {' and '.join(reasons)}. "
                "Please repeat the sign clearly with both hands visible."
            )
        else:
            explanation = (
                "Reliability auditor indicates good landmark presence and clear separation between candidate signs."
            )

        return {
            "reliability_status": "uncertain" if is_uncertain else "reliable",
            "unreliable_probability": round(unreliable_prob, 4),
            "repeat_recommended": is_uncertain,
            "explanation": explanation,
            "top_factors": top_factors,
            "auditor_source": source,
        }


_shap_service: ShapReliabilityService | None = None


def get_shap_service() -> ShapReliabilityService:
    """Return cached singleton ShapReliabilityService."""
    global _shap_service
    if _shap_service is None:
        _shap_service = ShapReliabilityService()
    return _shap_service
