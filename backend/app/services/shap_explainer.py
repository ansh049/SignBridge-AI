"""SHAP-explainable prediction reliability auditing service."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import shap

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
    "mean_visibility": "overall landmark visibility",
    "hand_visibility_pct": "hand visibility percentage",
    "missing_landmark_pct": "missing landmark percentage",
    "inter_frame_displacement": "hand movement displacement",
    "motion_velocity": "motion velocity",
    "sign_duration": "sign duration",
    "top1_prob": "top prediction probability",
    "top2_prob": "runner-up probability",
    "top1_top2_margin": "margin between top two candidate signs",
    "occlusion_indicator": "hand occlusion indicator",
}


class ShapReliabilityService:
    """Wraps the Scikit-Learn reliability classifier and SHAP TreeExplainer."""

    def __init__(self, auditor_path: Path | None = None) -> None:
        settings = get_settings()
        self.auditor_path = Path(auditor_path or settings.shap_auditor_path)
        self.model: Any | None = None
        self.explainer: shap.TreeExplainer | None = None
        self.feature_order: list[str] = list(DEFAULT_AUDITOR_FEATURES)
        self.threshold: float = 0.5
        self.loaded = False
        self._try_load()

    def _resolve(self, p: Path) -> Path:
        if p.is_absolute():
            return p
        backend_root = Path(__file__).resolve().parents[2]
        return (backend_root / p).resolve()

    def _try_load(self) -> None:
        resolved = self._resolve(self.auditor_path)
        if not resolved.exists():
            logger.warning("SHAP auditor not found at %s; using heuristic fallback.", resolved)
            return

        meta_path = resolved.parent / "shap_auditor_metadata.json"
        if meta_path.exists():
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            self.feature_order = meta.get("feature_order", list(DEFAULT_AUDITOR_FEATURES))
            self.threshold = float(meta.get("unreliable_threshold", 0.5))

        self.model = joblib.load(resolved)
        self.explainer = shap.TreeExplainer(self.model)
        self.loaded = True
        logger.info("Loaded SHAP reliability auditor from %s", resolved)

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

        mean_vis = float(stats.get("mean_visibility", 0.0))
        l_vis = float(stats.get("left_hand_visible_ratio", 0.0))
        r_vis = float(stats.get("right_hand_visible_ratio", 0.0))
        hand_vis_pct = 0.5 * (l_vis + r_vis)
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
        return np.array([values[name] for name in self.feature_order], dtype=np.float32)

    def audit(
        self,
        stats: dict[str, float],
        probs: np.ndarray,
        duration_frames: int,
        is_valid: bool,
    ) -> dict[str, Any]:
        """Score prediction reliability and return SHAP feature explanations."""
        if not is_valid:
            return {
                "reliability_status": "uncertain",
                "unreliable_probability": 1.0,
                "repeat_recommended": True,
                "explanation": "Prediction flagged as uncertain because no valid hand or pose landmarks were detected. Please repeat the sign inside the camera frame.",
                "top_factors": [],
                "auditor_source": "validity_gate",
            }

        feat_vec = self._build_feature_vector(stats, probs, duration_frames)

        if not self.loaded or self.model is None or self.explainer is None:
            margin = float(feat_vec[self.feature_order.index("top1_top2_margin")])
            occ = float(feat_vec[self.feature_order.index("occlusion_indicator")])
            unreliable = margin < 0.15 or occ > 0.5
            return {
                "reliability_status": "uncertain" if unreliable else "reliable",
                "unreliable_probability": 0.8 if unreliable else 0.2,
                "repeat_recommended": unreliable,
                "explanation": (
                    "Prediction flagged as uncertain by fallback heuristic due to occlusion or small top-2 margin."
                    if unreliable
                    else "Prediction passed fallback validity checks."
                ),
                "top_factors": [],
                "auditor_source": "heuristic_fallback",
            }

        x_2d = feat_vec.reshape(1, -1)
        unreliable_prob = float(self.model.predict_proba(x_2d)[0][1])
        is_uncertain = unreliable_prob >= self.threshold

        shap_values = self.explainer.shap_values(x_2d)
        if isinstance(shap_values, list):
            contrib = np.asarray(shap_values[1][0], dtype=np.float64)
        elif shap_values.ndim == 3:
            contrib = np.asarray(shap_values[0, :, 1], dtype=np.float64)
        else:
            contrib = np.asarray(shap_values[0], dtype=np.float64)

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
                "Reliability auditor indicates good landmark visibility and separation between candidate signs."
            )

        return {
            "reliability_status": "uncertain" if is_uncertain else "reliable",
            "unreliable_probability": round(unreliable_prob, 4),
            "repeat_recommended": is_uncertain,
            "explanation": explanation,
            "top_factors": top_factors,
            "auditor_source": "shap_tree_explainer",
        }


_shap_service: ShapReliabilityService | None = None


def get_shap_service() -> ShapReliabilityService:
    """Return cached singleton ShapReliabilityService."""
    global _shap_service
    if _shap_service is None:
        _shap_service = ShapReliabilityService()
    return _shap_service
