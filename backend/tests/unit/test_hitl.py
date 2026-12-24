"""Unit and lifecycle tests for hardened HITL auth, RBAC, callbacks, and secret guards."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.core.security import create_staff_jwt
from app.main import app

client = TestClient(app)


def _staff_headers(staff_id: str = "OFF-101", role: str = "officer") -> dict[str, str]:
    token, _ = create_staff_jwt(staff_id=staff_id, role=role)
    return {"Authorization": f"Bearer {token}"}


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


def test_list_drafts_rejects_missing_and_spoofed_headers() -> None:
    unauth = client.get("/api/drafts")
    assert unauth.status_code == 401

    spoofed = client.get(
        "/api/drafts",
        headers={"X-Staff-Role": "admin", "X-Staff-Id": "FAKE-ADMIN"},
    )
    assert spoofed.status_code == 401

    auth = client.get("/api/drafts", headers=_staff_headers())
    assert auth.status_code == 200


def test_approve_reject_conflict_and_jwt_revocation() -> None:
    draft_id = _create_sample_draft()
    headers = _staff_headers()
    app_resp = client.post(
        f"/api/drafts/{draft_id}/approve",
        json={"comment": "Verified documents"},
        headers=headers,
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "approved"

    dup = client.post(
        f"/api/drafts/{draft_id}/reject",
        json={"comment": "Too late"},
        headers=headers,
    )
    assert dup.status_code == 409

    # Logout revokes the token immediately
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    assert client.get("/api/drafts", headers=headers).status_code == 401


def test_hitl_callback_auth_and_idempotency(monkeypatch: pytest.MonkeyPatch) -> None:
    draft_id = _create_sample_draft()
    secret = "test-webhook-secret-123456"
    monkeypatch.setattr(get_settings(), "hitl_webhook_secret", secret)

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


def test_production_secrets_fail_closed() -> None:
    weak = Settings(
        app_env="production",
        jwt_secret_key="change-me-in-production",
        hitl_webhook_secret="",
        allowed_origins="*",
    )
    with pytest.raises(RuntimeError, match="Production security configuration invalid"):
        weak.validate_production_secrets()

    strong = Settings(
        app_env="production",
        jwt_secret_key="a" * 40,
        hitl_webhook_secret="b" * 24,
        allowed_origins="https://signbridge.example.edu",
    )
    strong.validate_production_secrets()


def test_n8n_workflow_has_main_wait_node_header_auth_and_retries() -> None:
    wf_path = Path(__file__).resolve().parents[3] / "n8n" / "workflows" / "hitl_ticket_approval.json"
    data = json.loads(wf_path.read_text(encoding="utf-8"))
    wait_nodes = [n for n in data["nodes"] if n["type"] == "n8n-nodes-base.wait"]
    assert len(wait_nodes) == 1
    assert wait_nodes[0]["parameters"]["amount"] == 30
    assert wait_nodes[0]["parameters"]["unit"] == "minutes"

    webhook_nodes = [n for n in data["nodes"] if n["type"] == "n8n-nodes-base.webhook"]
    assert webhook_nodes[0]["parameters"]["authentication"] == "headerAuth"

    http_nodes = [n for n in data["nodes"] if n["type"] == "n8n-nodes-base.httpRequest"]
    assert http_nodes[0]["retryOnFail"] is True
