"""Server-side speech transcription route (optional Whisper provider)."""

from __future__ import annotations

import logging
import tempfile
from pathlib import Path

import anyio
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile, status
from pydantic import BaseModel

from app.core.rate_limit import limiter
from app.services.speech_recognition import (
    MAX_AUDIO_UPLOAD_BYTES,
    WhisperProvider,
    validate_audio_upload,
)

logger = logging.getLogger("signbridge.routes.speech")

router = APIRouter(prefix="/api/speech", tags=["speech"])


class SpeechTranscriptionResponse(BaseModel):
    """Typed response contract for server-side speech transcription."""

    text: str
    language: str
    provider: str
    confidence: float | None = None


@router.post("/transcribe", response_model=SpeechTranscriptionResponse)
@limiter.limit("15/minute")
async def transcribe_audio(
    request: Request,  # noqa: ARG001 - required by slowapi
    file: UploadFile = File(...),
    language: str | None = Form(default=None),
) -> SpeechTranscriptionResponse:
    """Validate and transcribe an uploaded audio clip via optional faster-whisper."""
    provider = WhisperProvider()
    if not provider.is_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Server-side speech transcription requires the optional `faster-whisper` package.",
        )

    safe_lang: str | None = None
    if language is not None and language.strip():
        normalized = language.strip().lower()
        if normalized not in {"en", "hi"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported language code. Allowed values: 'en', 'hi'.",
            )
        safe_lang = normalized

    # Read up to limit + 1 byte to reject oversized payloads without unbounded memory use.
    data = await file.read(MAX_AUDIO_UPLOAD_BYTES + 1)
    try:
        validate_audio_upload(file.filename, file.content_type, len(data))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    suffix = Path(file.filename or "audio.wav").suffix.lower() or ".wav"
    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp.write(data)
            tmp_path = Path(tmp.name)

        result = await anyio.to_thread.run_sync(provider.transcribe_file, tmp_path, safe_lang)
        return SpeechTranscriptionResponse(
            text=result.text,
            language=result.language,
            provider=result.provider,
            confidence=result.confidence,
        )
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:  # noqa: BLE001
        logger.warning("Speech transcription failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to transcribe audio clip.",
        ) from exc
    finally:
        await file.close()
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)
