"""Agent 1 — GlossNormalizerAgent.

Converts accepted ISL gloss sequences into understandable English or Hindi
requests while preserving user intent and never inventing missing details.
Uses Gemini Interactions API (`gemini-helium`) when configured and not running
a deterministic evaluation seed; otherwise uses deterministic local templates.
"""

from __future__ import annotations

import logging
from typing import Literal

from pydantic import BaseModel, Field

from app.agents.tools import normalize_glosses
from app.services.gemini_client import generate_text, is_gemini_configured

logger = logging.getLogger("signbridge.gloss_agent")


class GlossNormalizationResult(BaseModel):
    """Typed output contract for GlossNormalizerAgent."""

    original_glosses: list[str]
    cleaned_glosses: list[str]
    normalized_sentence: str
    detected_intent: Literal["policy_inquiry", "service_request", "complaint", "unclear"]
    target_language: Literal["en", "hi"]
    missing_information: list[str] = Field(default_factory=list)
    clarification_required: bool = False
    clarification_question: str | None = None
    execution_mode: str = Field(default="deterministic_local")


def _detect_intent(tokens: list[str]) -> Literal["policy_inquiry", "service_request", "complaint", "unclear"]:
    if not tokens:
        return "unclear"
    joined = " ".join(tokens).lower()
    if any(w in joined for w in ("complaint", "issue", "problem", "broken", "grievance")):
        return "complaint"
    if any(w in joined for w in ("need", "apply", "request", "replace", "submit", "book", "certificate", "id card", "hostel")):
        return "service_request"
    if any(w in joined for w in ("what", "where", "when", "how", "who", "document", "contact", "office")):
        return "policy_inquiry"
    return "policy_inquiry"


def run_gloss_normalizer(
    glosses: list[str],
    target_language: Literal["en", "hi"] = "en",
    *,
    use_live_model: bool = True,
) -> GlossNormalizationResult:
    """Normalize an ISL gloss sequence into a structured request."""
    cleaned = normalize_glosses(glosses)

    if not cleaned:
        return GlossNormalizationResult(
            original_glosses=glosses,
            cleaned_glosses=[],
            normalized_sentence="",
            detected_intent="unclear",
            target_language=target_language,
            missing_information=["No valid ISL gloss tokens were received."],
            clarification_required=True,
            clarification_question=(
                "कृपया अपना संकेत फिर से स्पष्ट रूप से दिखाएं।"
                if target_language == "hi"
                else "Please repeat your sign sequence clearly so I can understand your request."
            ),
            execution_mode="deterministic_local",
        )

    intent = _detect_intent(cleaned)
    phrase = " ".join(t.lower() for t in cleaned)
    if target_language == "hi":
        sentence = f"उपयोगकर्ता का अनुरोध: {phrase}."
    else:
        if intent == "service_request":
            sentence = f"I would like to request assistance regarding: {phrase}."
        elif intent == "complaint":
            sentence = f"I would like to raise a service complaint regarding: {phrase}."
        else:
            sentence = f"Information needed about: {phrase}."

    execution_mode = "deterministic_local"
    missing: list[str] = []
    if len(cleaned) == 1 and cleaned[0] in {"HELP", "PLEASE", "NEED", "REQUEST", "OFFICE"}:
        missing.append("Please specify which service or document you need help with.")

    if use_live_model and not missing and is_gemini_configured():
        lang_label = "Hindi (Devanagari)" if target_language == "hi" else "English"
        system_instruction = (
            "You convert Indian Sign Language (ISL) gloss tokens into one clear, natural, "
            f"polite {lang_label} sentence for a campus helpdesk. Preserve every important "
            "term verbatim. Never invent names, roll numbers, dates, forms, or policies."
        )
        text, model_id = generate_text(
            f"ISL gloss sequence: {' '.join(cleaned)}",
            system_instruction=system_instruction,
            thinking_level="low",
        )
        sentence = text
        execution_mode = model_id

    return GlossNormalizationResult(
        original_glosses=glosses,
        cleaned_glosses=cleaned,
        normalized_sentence=sentence,
        detected_intent=intent,
        target_language=target_language,
        missing_information=missing,
        clarification_required=bool(missing),
        clarification_question=missing[0] if missing else None,
        execution_mode=execution_mode,
    )
