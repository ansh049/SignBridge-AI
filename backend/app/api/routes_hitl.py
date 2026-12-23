"""Human-in-the-loop (HITL) draft, approval, rejection, edit, and n8n callback routes.

Safety invariants:
  - AI agents never execute official actions directly.
  - Every draft starts in `pending_review`.
  - Duplicate callbacks or re-approving finalized/expired drafts return 409 Conflict.
  - Every transition writes an immutable `AuditEvent` record.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.core.db_mongo import get_mongo_db, log_session_event
from app.core.security import verify_staff_auth, verify_webhook_secret
from app.services.n8n_client import trigger_hitl_webhook

router = APIRouter(prefix="/api", tags=["hitl"])
logger = logging.getLogger("signbridge.hitl")

DraftStatus = Literal[
    "pending_review",
    "approved",
    "edited",
    "rejected",
    "executed",
    "failed",
    "expired",
]

FINAL_STATES = frozenset({"approved", "edited", "rejected", "executed", "failed", "expired"})


class CreateDraftRequest(BaseModel):
    session_id: str = Field(..., min_length=1)
    draft_type: str = Field(default="service_request")
    service_type: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1)
    required_documents: list[str] = Field(default_factory=list)
    policy_evidence: list[dict[str, Any]] = Field(default_factory=list)


class StaffDecisionRequest(BaseModel):
    comment: str | None = Field(default=None)
    edited_content: dict[str, Any] | None = Field(default=None)


class HitlCallbackRequest(BaseModel):
    draft_id: str
    decision: Literal["approved", "edited", "rejected", "expired"]
    officer_id: str
    comment: str | None = None
    edited_content: dict[str, Any] | None = None


class DraftResponse(BaseModel):
    id: str
    session_id: str
    draft_type: str
    draft_content: dict[str, Any]
    policy_evidence: list[dict[str, Any]]
    status: DraftStatus
    created_at: str
    updated_at: str
    expires_at: str
    audit_events: list[dict[str, Any]] = Field(default_factory=list)
    n8n_trigger: dict[str, Any] | None = None


# Local transactional store used when Neon DATABASE_URL is not configured.
_DRAFTS: dict[str, dict[str, Any]] = {}
_PROCESSED_CALLBACK_IDS: set[str] = set()


def _persist_draft_mongo(draft: dict[str, Any]) -> None:
    """Upsert draft document into MongoDB when MONGODB_URI is configured."""
    db = get_mongo_db()
    if db is None:
        return
    try:
        db["agent_drafts"].update_one(
            {"id": draft["id"]},
            {"$set": dict(draft)},
            upsert=True,
        )
    except Exception as exc:  # noqa: BLE001 - keep local store active on DB outage
        logger.warning("MongoDB draft persist failed: %s", exc)


def _record_audit(draft: dict[str, Any], event_type: str, actor: str, metadata: dict[str, Any]) -> None:
    event = {
        "id": f"AUD-{uuid.uuid4().hex[:8].upper()}",
        "event_type": event_type,
        "actor": actor,
        "resource_id": draft["id"],
        "metadata": metadata,
        "timestamp": datetime.now(UTC).isoformat(),
    }
    draft["audit_events"].append(event)
    db = get_mongo_db()
    if db is not None:
        try:
            db["audit_events"].insert_one(dict(event))
        except Exception as exc:  # noqa: BLE001 - audit log fallback
            logger.warning("MongoDB audit insert failed: %s", exc)
    log_session_event(event_type, draft["session_id"], {"draft_id": draft["id"], "actor": actor})


def _check_expiry(draft: dict[str, Any]) -> None:
    expires = datetime.fromisoformat(draft["expires_at"])
    if draft["status"] == "pending_review" and datetime.now(UTC) > expires:
        draft["status"] = "expired"
        draft["updated_at"] = datetime.now(UTC).isoformat()
        _record_audit(draft, "draft_expired", "system", {"reason": "30_min_wait_timeout"})


def _get_or_404(draft_id: str) -> dict[str, Any]:
    draft = _DRAFTS.get(draft_id)
    if not draft:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Draft not found.")
    _check_expiry(draft)
    return draft


def _apply_decision(
    draft: dict[str, Any],
    decision: Literal["approved", "edited", "rejected", "expired"],
    actor: str,
    comment: str | None = None,
    edited_content: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if draft["status"] in FINAL_STATES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Draft is already in final state '{draft['status']}' and cannot be modified.",
        )

    now = datetime.now(UTC).isoformat()
    if decision == "edited" and edited_content:
        draft["draft_content"] = {**draft["draft_content"], **edited_content}

    draft["status"] = decision
    draft["updated_at"] = now
    _record_audit(
        draft,
        f"draft_{decision}",
        actor,
        {"comment": comment, "edited": bool(edited_content)},
    )
    _persist_draft_mongo(draft)
    return draft


@router.get("/drafts", response_model=list[DraftResponse])
async def list_drafts(_officer: str = Depends(verify_staff_auth)) -> list[DraftResponse]:
    """List all HITL drafts for authorized staff review."""
    for d in _DRAFTS.values():
        _check_expiry(d)
    return [DraftResponse(**d) for d in _DRAFTS.values()]


@router.get("/drafts/{draft_id}", response_model=DraftResponse)
async def get_draft(draft_id: str, _officer: str = Depends(verify_staff_auth)) -> DraftResponse:
    """Fetch a single draft and its full audit history."""
    return DraftResponse(**_get_or_404(draft_id))


@router.post("/drafts", response_model=DraftResponse, status_code=status.HTTP_201_CREATED)
async def create_draft(payload: CreateDraftRequest) -> DraftResponse:
    """Create a validated `pending_review` draft and trigger the n8n HITL webhook."""
    now = datetime.now(UTC)
    draft_id = f"DRF-{uuid.uuid4().hex[:10].upper()}"
    draft: dict[str, Any] = {
        "id": draft_id,
        "session_id": payload.session_id,
        "draft_type": payload.draft_type,
        "draft_content": {
            "service_type": payload.service_type,
            "description": payload.description,
            "required_documents": payload.required_documents,
        },
        "policy_evidence": payload.policy_evidence,
        "status": "pending_review",
        "created_at": now.isoformat(),
        "updated_at": now.isoformat(),
        "expires_at": (now + timedelta(minutes=30)).isoformat(),
        "audit_events": [],
        "n8n_trigger": None,
    }
    _record_audit(draft, "draft_created", "ticket_drafter_agent", {"session_id": payload.session_id})
    _DRAFTS[draft_id] = draft

    n8n_res = await trigger_hitl_webhook(
        {
            "draft_id": draft_id,
            "session_id": payload.session_id,
            "service_type": payload.service_type,
            "status": "pending_review",
        }
    )
    draft["n8n_trigger"] = n8n_res
    _persist_draft_mongo(draft)
    return DraftResponse(**draft)


@router.post("/drafts/{draft_id}/approve", response_model=DraftResponse)
async def approve_draft(
    draft_id: str,
    body: StaffDecisionRequest,
    officer_id: str = Depends(verify_staff_auth),
) -> DraftResponse:
    """Approve a pending draft as an authorized staff officer."""
    draft = _get_or_404(draft_id)
    _apply_decision(draft, "approved", actor=officer_id, comment=body.comment)
    return DraftResponse(**draft)


@router.post("/drafts/{draft_id}/edit", response_model=DraftResponse)
async def edit_draft(
    draft_id: str,
    body: StaffDecisionRequest,
    officer_id: str = Depends(verify_staff_auth),
) -> DraftResponse:
    """Edit and approve a pending draft as an authorized staff officer."""
    draft = _get_or_404(draft_id)
    _apply_decision(
        draft,
        "edited",
        actor=officer_id,
        comment=body.comment,
        edited_content=body.edited_content,
    )
    return DraftResponse(**draft)


@router.post("/drafts/{draft_id}/reject", response_model=DraftResponse)
async def reject_draft(
    draft_id: str,
    body: StaffDecisionRequest,
    officer_id: str = Depends(verify_staff_auth),
) -> DraftResponse:
    """Reject a pending draft with optional reason comment."""
    draft = _get_or_404(draft_id)
    _apply_decision(draft, "rejected", actor=officer_id, comment=body.comment)
    return DraftResponse(**draft)


@router.post("/hitl/callback", response_model=DraftResponse)
async def hitl_callback(
    body: HitlCallbackRequest,
    _secret: None = Depends(verify_webhook_secret),
) -> DraftResponse:
    """Authenticated, idempotent callback invoked when the n8n Wait node resumes."""
    key = f"{body.draft_id}:{body.decision}:{body.officer_id}"
    if key in _PROCESSED_CALLBACK_IDS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate callback already processed.",
        )

    draft = _get_or_404(body.draft_id)
    _apply_decision(
        draft,
        body.decision,
        actor=f"n8n:{body.officer_id}",
        comment=body.comment,
        edited_content=body.edited_content,
    )
    _PROCESSED_CALLBACK_IDS.add(key)
    return DraftResponse(**draft)
