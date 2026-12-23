"""AI Copilot API endpoint running the 3-agent SignBridge AI workflow."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.agents.agent import AgentWorkflowResult, run_copilot_workflow

router = APIRouter(prefix="/api/copilot", tags=["copilot"])


class CopilotAskRequest(BaseModel):
    """Request payload for running the 3-stage multi-agent workflow."""

    glosses: list[str] = Field(..., description="Recognized ISL gloss sequence.")
    target_language: Literal["en", "hi"] = Field(default="en")
    session_id: str | None = Field(default=None)
    user_context: dict[str, str] = Field(default_factory=dict)


@router.post("/ask", response_model=AgentWorkflowResult)
async def copilot_ask(payload: CopilotAskRequest) -> AgentWorkflowResult:
    """Execute GlossNormalizer -> PolicyGraphRAG -> TicketDrafter pipeline."""
    return run_copilot_workflow(
        glosses=payload.glosses,
        target_language=payload.target_language,
        session_id=payload.session_id,
        user_context=payload.user_context,
    )
