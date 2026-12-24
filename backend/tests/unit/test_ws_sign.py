"""Unit and integration tests for Stage 5 ONNX inference, SHAP auditing, and WebSocket."""

from fastapi.testclient import TestClient

from app.main import app
from app.services.isl_inference import TemporalStabilizer


def _make_hand(offset_x: float = 0.5, vis: float = 0.9) -> list[dict[str, float]]:
    return [{"x": offset_x + i * 0.005, "y": 0.5, "z": 0.0, "visibility": vis} for i in range(21)]


def _make_pose() -> list[dict[str, float]]:
    pose = [{"x": 0.5, "y": 0.4, "z": 0.0, "visibility": 0.95} for _ in range(33)]
    pose[11] = {"x": 0.35, "y": 0.4, "z": 0.0, "visibility": 0.98}
    pose[12] = {"x": 0.65, "y": 0.4, "z": 0.0, "visibility": 0.98}
    return pose


def test_temporal_stabilizer_consensus_and_duplicate_suppression() -> None:
    stab = TemporalStabilizer(buffer_size=5, min_consensus=3, confidence_threshold=0.55)
    assert stab.update("HELP", 0.9, True)["token_accepted"] is False
    assert stab.update("HELP", 0.9, True)["token_accepted"] is False
    r3 = stab.update("HELP", 0.9, True)
    assert r3["token_accepted"] is True
    assert r3["gloss_sequence"] == ["HELP"]
    # Duplicate consecutive prediction should not re-append
    r4 = stab.update("HELP", 0.9, True)
    assert r4["token_accepted"] is False
    assert r4["gloss_sequence"] == ["HELP"]
    # Unreliable prediction should be ignored
    r5 = stab.update("ID", 0.9, False)
    assert r5["token_accepted"] is False
    assert r5["gloss_sequence"] == ["HELP"]


def test_ws_sign_stream_ping_reset_and_prediction() -> None:
    client = TestClient(app)
    with client.websocket_connect("/ws/sign-stream") as ws:
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}

        # Empty frames -> safely flagged uncertain
        ws.send_json({"type": "frames", "frames": [], "session_id": "test-1"})
        empty_res = ws.receive_json()
        assert empty_res["type"] == "prediction"
        assert empty_res["reliability"]["reliability_status"] == "uncertain"
        assert empty_res["reliability"]["repeat_recommended"] is True

        # Valid frames -> ONNX + SHAP response returned
        frames = [
            {"left_hand": _make_hand(0.4 + 0.002 * t), "right_hand": _make_hand(0.6), "pose": _make_pose()}
            for t in range(30)
        ]
        ws.send_json({"type": "frames", "frames": frames, "session_id": "test-1"})
        res = ws.receive_json()
        assert res["type"] == "prediction"
        assert res["model_loaded"] is True
        assert "predicted_sign" in res
        assert "top_k" in res and len(res["top_k"]) >= 1
        assert "reliability" in res
        assert "latency_ms" in res and res["latency_ms"]["total"] >= 0.0

        # Manual confirm & reset
        ws.send_json({"type": "confirm_manual", "label": "hello"})
        confirmed = ws.receive_json()
        assert confirmed["type"] == "gloss_updated"
        assert "HELLO" in confirmed["gloss_sequence"]

        ws.send_json({"type": "reset"})
        reset_res = ws.receive_json()
        assert reset_res == {"type": "reset_ack", "gloss_sequence": []}

        # Bounds check: too many frames rejected cleanly
        ws.send_json({"type": "frames", "frames": [{}] * 120})
        err_frames = ws.receive_json()
        assert err_frames["type"] == "error"
        assert err_frames["error"] == "too_many_frames"

        # Invalid JSON rejected cleanly
        ws.send_text("{not-json")
        err_json = ws.receive_json()
        assert err_json["type"] == "error"
        assert err_json["error"] == "invalid_json"
