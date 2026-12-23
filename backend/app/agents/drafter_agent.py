"""Agent 3 — TicketDrafterAgent.

Drafts structured helpdesk tickets strictly when verified policy evidence exists.
SAFETY INVARIANT: Never submits or executes official actions directly. All drafts
leave this agent with status `pending_review` for human staff approval.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.agents.gloss_agent import GlossNormalizationResult
from app.agents.policy_agent import PolicyRetrievalResult
from app.agents.tools import create_ticket_draft_id


class TicketDraftResult(BaseModel):
    """Typed output contract for TicketDrafterAgent."""

    draft_created: bool
    draft_id: str | None = None
    status: Literal["pending_review", "not_required", "blocked_no_evidence"]
    service_type: str | None = None
    description: str | None = None
    required_documents: list[str] = Field(default_factory=list)
    missing_fields: list[str] = Field(default_factory=list)
    policy_reference_ids: list[str] = Field(default_factory=list)
    human_approval_required: bool = True
    reason: str


def run_ticket_drafter(
    norm: GlossNormalizationResult,
    policy: PolicyRetrievalResult,
    user_context: dict[str, str] | None = None,
    deterministic_eval_seed: str | None = None,
) -> TicketDraftResult:
    """Draft a `pending_review` ticket if an official action is requested and grounded."""
    if policy.refusal_status:
        return TicketDraftResult(
            draft_created=False,
            status="blocked_no_evidence",
            human_approval_required=True,
            reason="Ticket drafting blocked because no verified institutional policy evidence was found.",
        )

    if norm.detected_intent not in ("service_request", "complaint"):
        return TicketDraftResult(
            draft_created=False,
            status="not_required",
            service_type=policy.identified_service,
            required_documents=policy.required_documents,
            policy_reference_ids=[c.ref_id for c in policy.source_references],
            human_approval_required=False,
            reason="Informational policy inquiry does not require an official ticket draft.",
        )

    ctx = user_context or {}
    missing_fields: list[str] = []
    for field in ("applicant_id", "contact_info"):
        if not ctx.get(field):
            missing_fields.append(field)

    seed = f"{deterministic_eval_seed}:{policy.identified_service}:{norm.normalized_sentence}" if deterministic_eval_seed else None
    draft_id = create_ticket_draft_id(deterministic_seed=seed)

    return TicketDraftResult(
        draft_created=True,
        draft_id=draft_id,
        status="pending_review",
        service_type=policy.identified_service or "General Campus Service",
        description=norm.normalized_sentence,
        required_documents=policy.required_documents,
        missing_fields=missing_fields,
        policy_reference_ids=[c.ref_id for c in policy.source_references],
        human_approval_required=True,
        reason="Structured draft prepared. Authorized staff approval is required before execution.",
    )
