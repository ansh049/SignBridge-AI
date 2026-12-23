"""WebSocket endpoint for real-time ISL landmark streaming and inference."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.services.isl_inference import TemporalStabilizer, get_inference_service
from app.services.landmark_preprocessing import DEFAULT_SEQ_LEN
from app.services.shap_explainer import get_shap_service

router = APIRouter(tags=["sign-stream"])
logger = logging.getLogger("signbridge.ws_sign")


@router.websocket("/ws/sign-stream")
async def sign_stream_ws(websocket: WebSocket) -> None:
    """Accept compact JSON landmark windows (never raw video) and return predictions + SHAP audit."""
    await websocket.accept()
    inference = get_inference_service()
    auditor = get_shap_service()
    stabilizer = TemporalStabilizer()
    logger.info("WebSocket /ws/sign-stream connected (model_loaded=%s)", inference.loaded)

    try:
        while True:
            payload: dict[str, Any] = await websocket.receive_json()
            msg_type = payload.get("type", "frames")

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
                label = str(payload.get("label", ""))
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

            seq_len = int(payload.get("seq_len", DEFAULT_SEQ_LEN))
            top_k = int(payload.get("top_k", 3))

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
                    "session_id": payload.get("session_id"),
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
    except Exception as exc:
        logger.exception("WebSocket /ws/sign-stream error")
        try:
            await websocket.send_json(
                {
                    "type": "error",
                    "error": "inference_error",
                    "detail": str(exc),
                }
            )
        except RuntimeError:
            logger.debug("Could not send error frame; WebSocket already closed.")
