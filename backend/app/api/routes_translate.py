"""Reverse translation API routes (English/Hindi -> ISL gloss & sign sequence)."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.text_to_isl import translate_text_to_isl

router = APIRouter(prefix="/api", tags=["translate"])


class TextToIslRequest(BaseModel):
    """Request payload for English/Hindi to ISL gloss translation."""

    text: str = Field(..., min_length=1, max_length=1000)
    language: Literal["auto", "en", "hi"] = Field(default="auto")


class SignItemResponse(BaseModel):
    """Resolved visual sign item with match strategy and fallback metadata."""

    gloss: str
    original_token: str
    match_type: Literal["exact", "synonym", "fingerspell", "unavailable"]
    source: str | None = None
    video_url: str | None = None
    asset_available: bool = False
    letters: list[str] = Field(default_factory=list)


class TextToIslResponse(BaseModel):
    """Structured response for Direction B reverse translation."""

    source_text: str
    detected_language: Literal["en", "hi"]
    normalized_text: str
    gloss_sequence: list[str]
    sign_items: list[SignItemResponse]
    nlp_engine: str
    disclaimer: str


@router.post("/text-to-isl", response_model=TextToIslResponse)
async def text_to_isl_endpoint(payload: TextToIslRequest) -> TextToIslResponse:
    """Translate English or Hindi text into an ordered ISL-oriented gloss sequence."""
    try:
        result = translate_text_to_isl(text=payload.text, language=payload.language)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return TextToIslResponse(**result)
