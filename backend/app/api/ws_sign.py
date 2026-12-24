"""Hardened WebSocket endpoint for real-time ISL landmark streaming and inference."""

from __future__ import annotations

import json
import logging
import time
from collections import deque
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status

from app.core.config import get_settings
from app.core.security import is_origin_allowed
from app.services.isl_inference import TemporalStabilizer, get_inference_service
from app.services.landmark_preprocessing import DEFAULT_SEQ_LEN, MAX_SEQ_LEN, MIN_SEQ_LEN
from app.services.shap_explainer import get_shap_service

router = APIRouter(tags=["sign-stream"])
logger = logging.getLogger("signbridge.ws_sign")

_MAX_TOP_K = 10
_MAX_LABEL_LEN = 64
_MAX_SESSION_ID_LEN = 64


def _clamp_int(value: Any, default: int, minimum: int, maximum: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return default
    return max(minimum, min(maximum, parsed))


@router.websocket("/ws/sign-stream")
async def sign_stream_ws(websocket: WebSocket) -> None:
    """Accept bounded JSON landmark windows (never raw video) and return predictions + SHAP audit."""
    settings = get_settings()
    origin = websocket.headers.get("origin")
    if not is_origin_allowed(origin):
        logger.warning("Rejected WebSocket connection from disallowed origin=%s", origin)
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Origin not allowed.")
        return

    await websocket.accept()
    inference = get_inference_service()
    auditor = get_shap_service()
    stabilizer = TemporalStabilizer()
    msg_timestamps: deque[float] = deque()
    logger.info("WebSocket /ws/sign-stream connected (model_loaded=%s)", inference.loaded)

    try:
        while True:
            raw_text = await websocket.receive_text()
            if len(raw_text.encode("utf-8")) > settings.ws_max_message_bytes:
                await websocket.send_json(
                    {
                        "type": "error",
                        "error": "payload_too_large",
                        "detail": f"Message exceeds {settings.ws_max_message_bytes} byte limit.",
                    }
                )
                continue

            now_mono = time.monotonic()
            while msg_timestamps and now_mono - msg_timestamps[0] > 60.0:
                msg_timestamps.popleft()
            if len(msg_timestamps) >= settings.ws_max_messages_per_min:
                await websocket.send_json(
                    {
                        "type": "error",
                        "error": "rate_limited",
                        "detail": "Message rate limit exceeded. Please slow down.",
                    }
                )
                continue
            msg_timestamps.append(now_mono)

            try:
                payload = json.loads(raw_text)
            except json.JSONDecodeError:
                await websocket.send_json(
                    {
                        "type": "error",
                        "error": "invalid_json",
                        "detail": "Payload must be valid JSON.",
                    }
                )
                continue

            if not isinstance(payload, dict):
                await websocket.send_json(
                    {
                        "type": "error",
                        "error": "invalid_payload",
                        "detail": "Payload must be a JSON object.",
                    }
                )
                continue

            msg_type = str(payload.get("type", "frames"))

            if msg_type == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            if msg_type == "reset":
                stabilizer.reset()
                await websocket.send_json(
                    {
                        "type": "reset_ack",
                        "gloss_sequence": [],
                    }
                )
                continue

            if msg_type == "confirm_manual":
                label = str(payload.get("label", ""))[:_MAX_LABEL_LEN].strip()
                seq = stabilizer.confirm_manual(label)
                await websocket.send_json(
                    {
                        "type": "gloss_updated",
                        "gloss_sequence": seq,
                    }
                )
                continue

            frames = payload.get("frames", [])
            if not isinstance(frames, list):
                await websocket.send_json(
                    {
                        "type": "error",
                        "error": "invalid_payload",
                        "detail": "'frames' must be a list of landmark frame objects.",
                    }
                )
                continue

            max_frames = min(settings.ws_max_frames_per_msg, MAX_SEQ_LEN)
            if len(frames) > max_frames:
                await websocket.send_json(
                    {
                        "type": "error",
                        "error": "too_many_frames",
                        "detail": f"At most {max_frames} frames allowed per message.",
                    }
                )
                continue

            seq_len = _clamp_int(payload.get("seq_len"), DEFAULT_SEQ_LEN, MIN_SEQ_LEN, MAX_SEQ_LEN)
            top_k = _clamp_int(payload.get("top_k"), 3, 1, _MAX_TOP_K)
            raw_session_id = payload.get("session_id")
            session_id = str(raw_session_id)[:_MAX_SESSION_ID_LEN] if raw_session_id is not None else None

            pred = inference.predict(frames=frames, seq_len=seq_len, top_k=top_k)
            audit = auditor.audit(
                stats=pred.stats,
                probs=pred.probs,
                duration_frames=pred.valid_frame_count,
                is_valid=pred.is_valid,
            )
            stab = stabilizer.update(
                label=pred.top_label,
                confidence=pred.confidence,
                is_reliable=(audit["reliability_status"] == "reliable"),
            )

            await websocket.send_json(
                {
                    "type": "prediction",
                    "session_id": session_id,
                    "predicted_sign": pred.top_label,
                    "confidence": pred.confidence,
                    "top_k": pred.top_k,
                    "reliability": audit,
                    "stabilized_label": stab["stabilized_label"],
                    "token_accepted": stab["token_accepted"],
                    "gloss_sequence": stab["gloss_sequence"],
                    "latency_ms": {
                        "preprocess": pred.preprocess_latency_ms,
                        "inference": pred.inference_latency_ms,
                        "total": round(pred.preprocess_latency_ms + pred.inference_latency_ms, 3),
                    },
                    "stats": {
                        k: round(float(v), 4) for k, v in pred.stats.items()
                    },
                    "model_loaded": inference.loaded,
                }
            )
    except WebSocketDisconnect:
        logger.info("WebSocket /ws/sign-stream disconnected")
    except Exception:
        logger.exception("WebSocket /ws/sign-stream error")
        try:
            await websocket.send_json(
                {
                    "type": "error",
                    "error": "inference_error",
                    "detail": "Unable to process sign frame payload.",
                }
            )
        except RuntimeError:
            logger.debug("Could not send error frame; WebSocket already closed.")
