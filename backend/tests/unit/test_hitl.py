"""Unit and lifecycle tests for Stage 10 HITL ticket approval & idempotent callbacks."""

import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app

client = TestClient(app)
STAFF_HEADERS = {"X-Staff-Role": "officer", "X-Staff-Id": "OFF-101"}


def _create_sample_draft() -> str:
    resp = client.post(
        "/api/drafts",
        json={
            "session_id": "SES-TEST-10",
            "service_type": "Bonafide Certificate",
            "description": "Student requests bonafide certificate for scholarship.",
            "required_documents": ["AC-102", "ID Card"],
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["status"] == "pending_review"
    return data["id"]


def test_list_drafts_requires_staff_auth() -> None:
    unauth = client.get("/api/drafts")
    assert unauth.status_code == 403
    auth = client.get("/api/drafts", headers=STAFF_HEADERS)
    assert auth.status_code == 200


def test_approve_edit_reject_and_conflict_on_repeat() -> None:
    draft_id = _create_sample_draft()
    app_resp = client.post(
        f"/api/drafts/{draft_id}/approve",
        json={"comment": "Verified documents"},
        headers=STAFF_HEADERS,
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "approved"

    # Re-approving finalized draft must fail with 409 Conflict
    dup = client.post(
        f"/api/drafts/{draft_id}/reject",
        json={"comment": "Too late"},
        headers=STAFF_HEADERS,
    )
    assert dup.status_code == 409


def test_hitl_callback_auth_and_idempotency() -> None:
    draft_id = _create_sample_draft()
    secret = get_settings().hitl_webhook_secret

    bad = client.post(
        "/api/hitl/callback",
        json={"draft_id": draft_id, "decision": "approved", "officer_id": "OFF-102"},
        headers={"X-HITL-Secret": "wrong-secret"},
    )
    assert bad.status_code == 401

    ok = client.post(
        "/api/hitl/callback",
        json={"draft_id": draft_id, "decision": "approved", "officer_id": "OFF-102"},
        headers={"X-HITL-Secret": secret},
    )
    assert ok.status_code == 200
    assert ok.json()["status"] == "approved"

    replay = client.post(
        "/api/hitl/callback",
        json={"draft_id": draft_id, "decision": "approved", "officer_id": "OFF-102"},
        headers={"X-HITL-Secret": secret},
    )
    assert replay.status_code == 409


def test_n8n_workflow_has_main_wait_node_with_30m_timeout() -> None:
    wf_path = Path(__file__).resolve().parents[3] / "n8n" / "workflows" / "hitl_ticket_approval.json"
    data = json.loads(wf_path.read_text(encoding="utf-8"))
    wait_nodes = [n for n in data["nodes"] if n["type"] == "n8n-nodes-base.wait"]
    assert len(wait_nodes) == 1
    assert wait_nodes[0]["parameters"]["amount"] == 30
    assert wait_nodes[0]["parameters"]["unit"] == "minutes"
