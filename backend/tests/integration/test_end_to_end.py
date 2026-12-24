"""End-to-end integration tests across Copilot -> HITL -> Staff Approval -> Direction B."""

from fastapi.testclient import TestClient

from app.core.security import create_staff_jwt
from app.main import app

client = TestClient(app)


def _staff_headers() -> dict[str, str]:
    token, _ = create_staff_jwt(staff_id="OFF-E2E-01", role="officer")
    return {"Authorization": f"Bearer {token}"}


def test_e2e_isl_copilot_to_approved_ticket() -> None:
    staff_headers = _staff_headers()
    # 1. Ask copilot with a grounded service request gloss sequence
    ask = client.post(
        "/api/copilot/ask",
        json={"glosses": ["BONAFIDE", "CERTIFICATE", "REQUEST"], "target_language": "en"},
    )
    assert ask.status_code == 200
    wf = ask.json()
    assert wf["status"] == "completed"
    assert wf["ticket_draft"]["draft_created"] is True
    assert wf["ticket_draft"]["status"] == "pending_review"
    assert len(wf["citations"]) >= 2

    # 2. Persist draft into HITL queue
    draft_resp = client.post(
        "/api/drafts",
        json={
            "session_id": wf["session_id"],
            "service_type": wf["ticket_draft"]["service_type"],
            "description": wf["ticket_draft"]["description"],
            "required_documents": wf["ticket_draft"]["required_documents"],
            "policy_evidence": wf["citations"],
        },
    )
    assert draft_resp.status_code == 201
    draft_id = draft_resp.json()["id"]
    assert draft_resp.json()["status"] == "pending_review"

    # 3. Authenticated staff approves the draft
    approve = client.post(
        f"/api/drafts/{draft_id}/approve",
        json={"comment": "All documents checked."},
        headers=staff_headers,
    )
    assert approve.status_code == 200
    approved = approve.json()
    assert approved["status"] == "approved"
    assert len(approved["audit_events"]) == 2

    # 4. Duplicate action rejected
    dup = client.post(
        f"/api/drafts/{draft_id}/approve",
        json={"comment": "Duplicate click"},
        headers=staff_headers,
    )
    assert dup.status_code == 409


def test_e2e_refusal_never_drafts_ticket() -> None:
    ask = client.post(
        "/api/copilot/ask",
        json={"glosses": ["BITCOIN", "AIRPLANE", "REFUND"], "target_language": "en"},
    )
    assert ask.status_code == 200
    wf = ask.json()
    assert wf["status"] == "refused"
    assert wf["ticket_draft"]["draft_created"] is False
    assert wf["ticket_draft"]["status"] == "blocked_no_evidence"


def test_e2e_direction_b_bilingual_translation() -> None:
    en = client.post("/api/text-to-isl", json={"text": "Please bring your ID card", "language": "en"})
    assert en.status_code == 200
    assert "ID_CARD" in en.json()["gloss_sequence"]

    hi = client.post("/api/text-to-isl", json={"text": "कृपया प्रतीक्षा करें", "language": "auto"})
    assert hi.status_code == 200
    assert hi.json()["detected_language"] == "hi"
    assert "WAIT" in hi.json()["gloss_sequence"]
