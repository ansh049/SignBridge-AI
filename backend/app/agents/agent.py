"""Root orchestrator for the 3-stage sequential Google ADK workflow.

Pipeline order (strictly non-recursive, 3 specialist stages):
  1. GlossNormalizerAgent -> GlossNormalizationResult
  2. PolicyGraphRAGAgent  -> PolicyRetrievalResult
  3. TicketDrafterAgent   -> TicketDraftResult

Includes configurable model routing metadata, max-3 retry/backoff guard, and
Langfuse Cloud observability hook.
"""

from __future__ import annotations

import logging
import time
import uuid
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.agents.drafter_agent import TicketDraftResult, run_ticket_drafter
from app.agents.gloss_agent import GlossNormalizationResult, run_gloss_normalizer
from app.agents.policy_agent import PolicyRetrievalResult, run_policy_agent
from app.core.observability import trace_workflow_span

logger = logging.getLogger("signbridge.agents")

MAX_RETRIES = 3


class AgentWorkflowResult(BaseModel):
    """Final typed response contract for the SignBridge AI copilot workflow."""

    workflow_id: str
    session_id: str
    status: Literal["completed", "needs_clarification", "refused", "failed"]
    models_routed: dict[str, str]
    normalization: GlossNormalizationResult
    policy: PolicyRetrievalResult | None = None
    ticket_draft: TicketDraftResult | None = None
    final_answer: str
    citations: list[dict[str, Any]] = Field(default_factory=list)
    trace_duration_ms: float = 0.0
    errors: list[str] = Field(default_factory=list)


def _with_retry(fn, *args, **kwargs):
    """Execute a step with up to MAX_RETRIES and exponential backoff."""
    last_exc: Exception | None = None
    for attempt in range(MAX_RETRIES):
        try:
            return fn(*args, **kwargs)
        except Exception as exc:  # noqa: BLE001 - retry transient tool/model errors
            last_exc = exc
            if attempt < MAX_RETRIES - 1:
                time.sleep(0.1 * (2**attempt))
    raise RuntimeError(f"Agent step failed after {MAX_RETRIES} attempts: {last_exc}") from last_exc


def run_copilot_workflow(
    glosses: list[str],
    target_language: Literal["en", "hi"] = "en",
    session_id: str | None = None,
    user_context: dict[str, str] | None = None,
    deterministic_eval_seed: str | None = None,
) -> AgentWorkflowResult:
    """Execute the 3-stage sequential SignBridge AI multi-agent workflow."""
    wf_id = f"WF-{uuid.uuid4().hex[:10].upper()}"
    sid = session_id or f"SES-{uuid.uuid4().hex[:8].upper()}"

    use_live = deterministic_eval_seed is None
    models_routed = {
        "gloss_normalizer": "deterministic_local",
        "policy_graphrag": "deterministic_local",
        "ticket_drafter": "deterministic_local",
    }

    with trace_workflow_span(
        name="signbridge_adk_workflow",
        session_id=sid,
        workflow_id=wf_id,
        metadata={"gloss_count": len(glosses), "lang": target_language},
    ) as span:
        # Stage 1: GlossNormalizerAgent
        norm: GlossNormalizationResult = _with_retry(
            run_gloss_normalizer, glosses, target_language, use_live_model=use_live
        )
        models_routed["gloss_normalizer"] = norm.execution_mode or "deterministic_local"
        if norm.clarification_required:
            return AgentWorkflowResult(
                workflow_id=wf_id,
                session_id=sid,
                status="needs_clarification",
                models_routed=models_routed,
                normalization=norm,
                final_answer=norm.clarification_question or "Please clarify your request.",
                trace_duration_ms=span["duration_ms"],
            )

        # Stage 2: PolicyGraphRAGAgent
        policy, _ = _with_retry(run_policy_agent, norm)
        if policy.refusal_status:
            draft = run_ticket_drafter(
                norm,
                policy,
                user_context=user_context,
                deterministic_eval_seed=deterministic_eval_seed,
            )
            return AgentWorkflowResult(
                workflow_id=wf_id,
                session_id=sid,
                status="refused",
                models_routed=models_routed,
                normalization=norm,
                policy=policy,
                ticket_draft=draft,
                final_answer=policy.grounded_answer,
                citations=[],
                trace_duration_ms=span["duration_ms"],
            )

        # Stage 3: TicketDrafterAgent
        draft = _with_retry(
            run_ticket_drafter,
            norm,
            policy,
            user_context=user_context,
            deterministic_eval_seed=deterministic_eval_seed,
        )

        return AgentWorkflowResult(
            workflow_id=wf_id,
            session_id=sid,
            status="completed",
            models_routed=models_routed,
            normalization=norm,
            policy=policy,
            ticket_draft=draft,
            final_answer=policy.grounded_answer,
            citations=[c.model_dump() for c in policy.source_references],
            trace_duration_ms=span["duration_ms"],
        )
