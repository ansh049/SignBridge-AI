"""Modular speech-recognition provider interface for Direction B.

Supports switching between:
  - Browser Web Speech API (client-side, zero backend compute)
  - Whisper (server-side via optional `faster-whisper` package)

Includes MIME/extension allowlist, upload size cap, thread-safe lazy model
caching, and optional preload helper for low-latency kiosk deployments.
"""

from __future__ import annotations

import logging
import threading
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

logger = logging.getLogger("signbridge.speech")

SpeechProviderName = Literal["web_speech", "whisper"]

ALLOWED_AUDIO_EXTENSIONS = frozenset({".wav", ".mp3", ".m4a", ".webm", ".ogg", ".flac"})
ALLOWED_AUDIO_CONTENT_TYPES = frozenset(
    {
        "audio/wav",
        "audio/x-wav",
        "audio/wave",
        "audio/mpeg",
        "audio/mp3",
        "audio/mp4",
        "audio/x-m4a",
        "audio/m4a",
        "audio/webm",
        "audio/ogg",
        "audio/flac",
        "application/octet-stream",
    }
)
MAX_AUDIO_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

_whisper_lock = threading.Lock()
_whisper_models: dict[str, object] = {}


@dataclass(frozen=True)
class TranscriptionResult:
    """Structured speech transcription result."""

    text: str
    language: str
    provider: SpeechProviderName
    confidence: float | None = None


def validate_audio_upload(filename: str | None, content_type: str | None, size_bytes: int) -> None:
    """Validate uploaded audio extension, MIME type, and size."""
    if size_bytes <= 0:
        raise ValueError("Uploaded audio file is empty.")
    if size_bytes > MAX_AUDIO_UPLOAD_BYTES:
        raise ValueError(
            f"Audio file exceeds the {MAX_AUDIO_UPLOAD_BYTES // (1024 * 1024)} MB upload limit."
        )
    suffix = Path(filename or "").suffix.lower()
    if suffix not in ALLOWED_AUDIO_EXTENSIONS:
        allowed = ", ".join(sorted(ALLOWED_AUDIO_EXTENSIONS))
        raise ValueError(f"Unsupported audio file extension '{suffix or 'none'}'. Allowed: {allowed}.")
    if content_type:
        base_mime = content_type.split(";", 1)[0].strip().lower()
        if base_mime and base_mime not in ALLOWED_AUDIO_CONTENT_TYPES:
            raise ValueError(f"Unsupported audio content type '{base_mime}'.")


class SpeechRecognizer(ABC):
    """Abstract interface for speech-to-text providers."""

    provider_name: SpeechProviderName

    @abstractmethod
    def is_available(self) -> bool:
        """Return True if the provider is ready for local inference."""

    @abstractmethod
    def transcribe_file(self, audio_path: Path, language: str | None = None) -> TranscriptionResult:
        """Transcribe an audio file into text."""


class WebSpeechClientProvider(SpeechRecognizer):
    """Placeholder marker indicating browser-side Web Speech API is used."""

    provider_name: SpeechProviderName = "web_speech"

    def is_available(self) -> bool:
        return True

    def transcribe_file(self, audio_path: Path, language: str | None = None) -> TranscriptionResult:
        raise NotImplementedError(
            "Web Speech API runs in the browser; use the Whisper provider for server-side audio files."
        )


class WhisperProvider(SpeechRecognizer):
    """Optional server-side Whisper transcription via `faster-whisper`."""

    provider_name: SpeechProviderName = "whisper"

    def __init__(self, model_size: str = "base") -> None:
        self.model_size = model_size

    def is_available(self) -> bool:
        try:
            import faster_whisper  # noqa: F401
        except ImportError:
            return False
        return True

    def _get_or_load_model(self):
        with _whisper_lock:
            cached = _whisper_models.get(self.model_size)
            if cached is not None:
                return cached
            from faster_whisper import WhisperModel

            logger.info("Loading faster-whisper model=%s on CPU (int8)", self.model_size)
            model = WhisperModel(self.model_size, device="cpu", compute_type="int8")
            _whisper_models[self.model_size] = model
            return model

    def preload(self) -> bool:
        """Pre-warm the Whisper model into the thread-safe cache."""
        if not self.is_available():
            return False
        self._get_or_load_model()
        return True

    def transcribe_file(self, audio_path: Path, language: str | None = None) -> TranscriptionResult:
        if not audio_path.exists():
            raise FileNotFoundError(f"Audio file not found: {audio_path}")
        if audio_path.stat().st_size > MAX_AUDIO_UPLOAD_BYTES:
            raise ValueError(
                f"Audio file exceeds the {MAX_AUDIO_UPLOAD_BYTES // (1024 * 1024)} MB upload limit."
            )
        suffix = audio_path.suffix.lower()
        if suffix not in ALLOWED_AUDIO_EXTENSIONS:
            raise ValueError(f"Unsupported audio file extension '{suffix}'.")
        if not self.is_available():
            raise RuntimeError(
                "Whisper provider requires optional dependency `faster-whisper`. "
                "Install with: pip install -e '.[speech]'"
            )

        model = self._get_or_load_model()
        segments, info = model.transcribe(str(audio_path), language=language)
        text = " ".join(seg.text.strip() for seg in segments).strip()
        return TranscriptionResult(
            text=text,
            language=info.language or (language or "en"),
            provider="whisper",
            confidence=getattr(info, "language_probability", None),
        )


def get_speech_provider(name: SpeechProviderName = "web_speech") -> SpeechRecognizer:
    """Factory returning the configured speech recognition provider."""
    if name == "whisper":
        return WhisperProvider()
    if name == "web_speech":
        return WebSpeechClientProvider()
    raise ValueError(f"Unsupported speech provider: {name}")
