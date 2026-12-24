"""Human-in-the-loop (HITL) draft, approval, rejection, edit, outbox retry, and callback routes.

Safety invariants:
  - AI agents never execute official actions directly.
  - Every draft starts in `pending_review`.
  - Staff routes require a verified signed Bearer JWT (no spoofable role headers).
  - Duplicate callbacks or re-deciding finalized/expired drafts return 409 Conflict.
  - Every transition writes an immutable `AuditEvent` record.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, Field

from app.core.rate_limit import limiter
from app.core.security import (
    StaffClaims,
    require_admin_role,
    verify_staff_auth,
    verify_webhook_secret,
)
from app.services import hitl_repository as repo

router = APIRouter(prefix="/api", tags=["hitl"])

DraftStatus = Literal[
    "pending_review",
    "approved",
    "edited",
    "rejected",
    "executed",
    "failed",
    "expired",
]


class CreateDraftRequest(BaseModel):
    session_id: str = Field(..., min_length=1, max_length=64)
    draft_type: str = Field(default="service_request", max_length=64)
    service_type: str = Field(..., min_length=1, max_length=120)
    description: str = Field(..., min_length=1, max_length=2000)
    required_documents: list[str] = Field(default_factory=list, max_length=25)
    policy_evidence: list[dict[str, Any]] = Field(default_factory=list, max_length=25)


class StaffDecisionRequest(BaseModel):
    comment: str | None = Field(default=None, max_length=1000)
    edited_content: dict[str, Any] | None = Field(default=None)


class HitlCallbackRequest(BaseModel):
    draft_id: str = Field(..., min_length=1, max_length=64)
    decision: Literal["approved", "edited", "rejected", "expired"]
    officer_id: str = Field(..., min_length=1, max_length=64)
    comment: str | None = Field(default=None, max_length=1000)
    edited_content: dict[str, Any] | None = Field(default=None)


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


@router.get("/drafts", response_model=list[DraftResponse])
async def list_drafts(_claims: StaffClaims = Depends(verify_staff_auth)) -> list[DraftResponse]:
    """List all HITL drafts for authenticated staff review."""
    rows = await repo.list_drafts()
    return [DraftResponse(**d) for d in rows]


@router.get("/drafts/{draft_id}", response_model=DraftResponse)
async def get_draft(
    draft_id: str,
    _claims: StaffClaims = Depends(verify_staff_auth),
) -> DraftResponse:
    """Fetch a single draft and its full audit history."""
    return DraftResponse(**await repo.get_draft(draft_id))


@router.post("/drafts", response_model=DraftResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("20/minute")
async def create_draft(request: Request, payload: CreateDraftRequest) -> DraftResponse:
    """Create a validated `pending_review` draft and queue the n8n HITL webhook."""
    del request
    draft = await repo.create_draft(
        session_id=payload.session_id.strip(),
        draft_type=payload.draft_type.strip(),
        service_type=payload.service_type.strip(),
        description=payload.description.strip(),
        required_documents=[d.strip()[:200] for d in payload.required_documents if d.strip()],
        policy_evidence=payload.policy_evidence,
    )
    return DraftResponse(**draft)


@router.post("/drafts/{draft_id}/approve", response_model=DraftResponse)
async def approve_draft(
    draft_id: str,
    body: StaffDecisionRequest,
    claims: StaffClaims = Depends(verify_staff_auth),
) -> DraftResponse:
    """Approve a pending draft as an authenticated staff officer."""
    draft = await repo.apply_decision(
        draft_id=draft_id,
        decision="approved",
        actor=claims.staff_id,
        officer_id=claims.staff_id,
        comment=body.comment,
    )
    return DraftResponse(**draft)


@router.post("/drafts/{draft_id}/edit", response_model=DraftResponse)
async def edit_draft(
    draft_id: str,
    body: StaffDecisionRequest,
    claims: StaffClaims = Depends(verify_staff_auth),
) -> DraftResponse:
    """Edit and approve a pending draft as an authenticated staff officer."""
    draft = await repo.apply_decision(
        draft_id=draft_id,
        decision="edited",
        actor=claims.staff_id,
        officer_id=claims.staff_id,
        comment=body.comment,
        edited_content=body.edited_content,
    )
    return DraftResponse(**draft)


@router.post("/drafts/{draft_id}/reject", response_model=DraftResponse)
async def reject_draft(
    draft_id: str,
    body: StaffDecisionRequest,
    claims: StaffClaims = Depends(verify_staff_auth),
) -> DraftResponse:
    """Reject a pending draft with optional reason comment."""
    draft = await repo.apply_decision(
        draft_id=draft_id,
        decision="rejected",
        actor=claims.staff_id,
        officer_id=claims.staff_id,
        comment=body.comment,
    )
    return DraftResponse(**draft)


@router.post("/hitl/callback", response_model=DraftResponse)
async def hitl_callback(
    body: HitlCallbackRequest,
    _secret: None = Depends(verify_webhook_secret),
) -> DraftResponse:
    """Authenticated, idempotent callback invoked when the n8n Wait node resumes."""
    key = f"{body.draft_id}:{body.decision}:{body.officer_id}"
    draft = await repo.apply_decision(
        draft_id=body.draft_id,
        decision=body.decision,
        actor=f"n8n:{body.officer_id}",
        officer_id=body.officer_id,
        comment=body.comment,
        edited_content=body.edited_content,
        callback_key=key,
    )
    return DraftResponse(**draft)


@router.post("/hitl/outbox/retry")
async def retry_outbox(
    claims: StaffClaims = Depends(verify_staff_auth),
) -> dict[str, Any]:
    """Retry failed n8n webhook notifications (admin role required)."""
    require_admin_role(claims)
    return await repo.retry_failed_outbox()
