"""ONNX Runtime ISL inference service and temporal prediction stabilizer."""

from __future__ import annotations

import json
import logging
import time
from collections import Counter, deque
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort

from app.core.config import get_settings
from app.services.landmark_preprocessing import DEFAULT_SEQ_LEN, preprocess_sequence

logger = logging.getLogger("signbridge.isl_inference")


def softmax(logits: np.ndarray) -> np.ndarray:
    """Numerically stable softmax over last axis."""
    shifted = logits - np.max(logits, axis=-1, keepdims=True)
    exp = np.exp(shifted)
    return exp / np.sum(exp, axis=-1, keepdims=True)


@dataclass
class PredictionResult:
    """Structured output of one ONNX sliding-window sign inference."""

    top_label: str
    confidence: float
    top_k: list[dict[str, Any]]
    probs: np.ndarray
    inference_latency_ms: float
    preprocess_latency_ms: float
    stats: dict[str, float]
    raw_frame_count: int
    valid_frame_count: int
    is_valid: bool


@dataclass
class TemporalStabilizer:
    """Smooths frame-window predictions into stable accepted gloss tokens."""

    buffer_size: int = 5
    min_consensus: int = 3
    confidence_threshold: float = 0.55
    _recent: deque[str] = field(default_factory=deque)
    accepted_glosses: list[str] = field(default_factory=list)

    def update(self, label: str, confidence: float, is_reliable: bool) -> dict[str, Any]:
        """Update rolling buffer and decide whether to emit a new gloss token."""
        if not is_reliable or confidence < self.confidence_threshold or label == "UNKNOWN":
            return {
                "stabilized_label": None,
                "token_accepted": False,
                "gloss_sequence": list(self.accepted_glosses),
            }

        self._recent.append(label)
        if len(self._recent) > self.buffer_size:
            self._recent.popleft()

        most_common_label, count = Counter(self._recent).most_common(1)[0]
        if count >= self.min_consensus:
            # Duplicate suppression: don't append same token twice consecutively
            if not self.accepted_glosses or self.accepted_glosses[-1] != most_common_label:
                self.accepted_glosses.append(most_common_label)
                return {
                    "stabilized_label": most_common_label,
                    "token_accepted": True,
                    "gloss_sequence": list(self.accepted_glosses),
                }
            return {
                "stabilized_label": most_common_label,
                "token_accepted": False,
                "gloss_sequence": list(self.accepted_glosses),
            }

        return {
            "stabilized_label": None,
            "token_accepted": False,
            "gloss_sequence": list(self.accepted_glosses),
        }

    def confirm_manual(self, label: str) -> list[str]:
        """Manually confirm and append a gloss token."""
        cleaned = label.strip().upper()
        if cleaned and (not self.accepted_glosses or self.accepted_glosses[-1] != cleaned):
            self.accepted_glosses.append(cleaned)
        return list(self.accepted_glosses)

    def reset(self) -> None:
        """Clear prediction buffer and accepted gloss sequence."""
        self._recent.clear()
        self.accepted_glosses.clear()


class ISLInferenceService:
    """CPU ONNX Runtime inference wrapper for isolated ISL classification."""

    def __init__(self, model_path: Path | None = None, label_map_path: Path | None = None) -> None:
        settings = get_settings()
        self.model_path = Path(model_path or settings.isl_onnx_model_path)
        self.label_map_path = Path(label_map_path or settings.isl_label_map_path)
        self.session: ort.InferenceSession | None = None
        self.labels: dict[int, str] = {}
        self.loaded = False
        self._try_load()

    def _resolve(self, p: Path) -> Path:
        if p.is_absolute():
            return p
        backend_root = Path(__file__).resolve().parents[2]
        return (backend_root / p).resolve()

    def _try_load(self) -> None:
        resolved_model = self._resolve(self.model_path)
        resolved_labels = self._resolve(self.label_map_path)
        if not resolved_model.exists() or not resolved_labels.exists():
            logger.warning(
                "ONNX model artifacts not found (model=%s, labels=%s); running uninitialized.",
                resolved_model,
                resolved_labels,
            )
            return

        self.session = ort.InferenceSession(
            str(resolved_model),
            providers=["CPUExecutionProvider"],
        )
        raw_map: dict[str, str] = json.loads(resolved_labels.read_text(encoding="utf-8"))
        self.labels = {int(k): str(v) for k, v in raw_map.items()}
        self.loaded = True
        logger.info("Loaded ONNX ISL model from %s (%d classes)", resolved_model, len(self.labels))

    def predict(
        self,
        frames: list[dict[str, Any]],
        seq_len: int = DEFAULT_SEQ_LEN,
        top_k: int = 3,
    ) -> PredictionResult:
        """Preprocess landmark frames and run ONNX inference."""
        t0 = time.perf_counter()
        seq = preprocess_sequence(frames, seq_len=seq_len)
        preprocess_ms = (time.perf_counter() - t0) * 1000.0

        if not seq.is_valid or not self.loaded or self.session is None:
            return PredictionResult(
                top_label="UNKNOWN",
                confidence=0.0,
                top_k=[],
                probs=np.zeros(max(len(self.labels), 1), dtype=np.float32),
                inference_latency_ms=0.0,
                preprocess_latency_ms=round(preprocess_ms, 3),
                stats=seq.stats,
                raw_frame_count=seq.raw_frame_count,
                valid_frame_count=seq.valid_frame_count,
                is_valid=False,
            )

        feat_batch = np.expand_dims(seq.features, axis=0).astype(np.float32)
        mask_batch = np.expand_dims(seq.mask, axis=0).astype(np.float32)

        t1 = time.perf_counter()
        logits = self.session.run(
            ["logits"],
            {"features": feat_batch, "mask": mask_batch},
        )[0][0]
        infer_ms = (time.perf_counter() - t1) * 1000.0

        probs = softmax(logits).astype(np.float32)
        k_eff = min(max(top_k, 1), len(probs))
        top_indices = np.argsort(probs)[::-1][:k_eff]

        top_candidates = [
            {
                "label": self.labels.get(int(idx), f"CLASS_{idx}"),
                "confidence": round(float(probs[idx]), 4),
            }
            for idx in top_indices
        ]

        return PredictionResult(
            top_label=top_candidates[0]["label"],
            confidence=top_candidates[0]["confidence"],
            top_k=top_candidates,
            probs=probs,
            inference_latency_ms=round(infer_ms, 3),
            preprocess_latency_ms=round(preprocess_ms, 3),
            stats=seq.stats,
            raw_frame_count=seq.raw_frame_count,
            valid_frame_count=seq.valid_frame_count,
            is_valid=True,
        )


_inference_service: ISLInferenceService | None = None


def get_inference_service() -> ISLInferenceService:
    """Return cached singleton ISLInferenceService."""
    global _inference_service
    if _inference_service is None:
        _inference_service = ISLInferenceService()
    return _inference_service
