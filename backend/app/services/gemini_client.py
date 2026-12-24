"""Server-side Gemini API helper for SignBridge AI.

Uses the Interactions API (`gemini-helium`) for optional text normalization and
`embedContent` (`gemini-embedding-2`) for live Pinecone vector retrieval.
API keys stay strictly server-side, `store: false` is sent on stateless calls,
and errors are surfaced directly rather than masked with fake model outputs.
"""

from __future__ import annotations

import logging
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger("signbridge.gemini")

GEMINI_API_BASE = "https://generativelanguage.googleapis.com"
USER_AGENT = "aistudio-build"


def get_gemini_api_key() -> str | None:
    """Return a configured Gemini API key (or None when running offline/local)."""
    settings = get_settings()
    key = settings.effective_gemini_api_key
    if not key:
        return None
    lowered = key.strip().lower()
    if any(marker in lowered for marker in ("change-me", "xxxxxxxx", "placeholder")):
        return None
    return key.strip()


def is_gemini_configured() -> bool:
    """Return True when a non-placeholder Gemini API key is configured."""
    return get_gemini_api_key() is not None


def _extract_interaction_text(payload: dict[str, Any]) -> str:
    """Extract output text from an Interactions API JSON response."""
    direct = payload.get("output_text")
    if isinstance(direct, str) and direct.strip():
        return direct.strip()
    steps = payload.get("steps")
    if isinstance(steps, list):
        chunks: list[str] = []
        for step in steps:
            if not isinstance(step, dict) or step.get("type") != "model_output":
                continue
            content = step.get("content")
            if isinstance(content, list):
                for block in content:
                    if isinstance(block, dict) and block.get("type") == "text":
                        text = block.get("text")
                        if isinstance(text, str):
                            chunks.append(text)
            elif isinstance(step.get("text"), str):
                chunks.append(step["text"])
        return "".join(chunks).strip()
    return ""


def generate_text(
    prompt: str,
    *,
    system_instruction: str | None = None,
    model: str | None = None,
    thinking_level: str = "low",
    timeout_s: float = 15.0,
) -> tuple[str, str]:
    """Call Gemini Interactions API (`store: false`).

    Returns `(output_text, model_id)`. Raises RuntimeError if unconfigured or if
    the upstream API returns an error.
    """
    api_key = get_gemini_api_key()
    if not api_key:
        raise RuntimeError("Gemini API key is not configured.")

    import httpx

    settings = get_settings()
    model_id = model or settings.gemini_model_fast
    body: dict[str, Any] = {
        "model": model_id,
        "input": prompt,
        "store": False,
        "generation_config": {"thinking_level": thinking_level},
    }
    if system_instruction:
        body["system_instruction"] = system_instruction

    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
        "User-Agent": USER_AGENT,
    }
    url = f"{GEMINI_API_BASE}/v1beta/interactions"

    with httpx.Client(timeout=timeout_s) as client:
        resp = client.post(url, json=body, headers=headers)
        if resp.status_code >= 400:
            raise RuntimeError(f"Gemini Interactions API error ({resp.status_code}): {resp.text[:300]}")
        payload = resp.json()

    text = _extract_interaction_text(payload)
    if not text:
        raise RuntimeError("Gemini Interactions API returned empty text output.")
    return text, model_id


def embed_text(
    text: str,
    *,
    model: str | None = None,
    output_dimensionality: int | None = None,
    timeout_s: float = 15.0,
) -> list[float]:
    """Generate a dense embedding via `gemini-embedding-2`."""
    api_key = get_gemini_api_key()
    if not api_key:
        raise RuntimeError("Gemini API key is not configured.")

    import httpx

    settings = get_settings()
    model_id = model or settings.gemini_embedding_model
    url = f"{GEMINI_API_BASE}/v1beta/models/{model_id}:embedContent"
    body: dict[str, Any] = {
        "model": f"models/{model_id}",
        "content": {"parts": [{"text": text}]},
    }
    if output_dimensionality is not None:
        body["outputDimensionality"] = output_dimensionality

    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
        "User-Agent": USER_AGENT,
    }

    with httpx.Client(timeout=timeout_s) as client:
        resp = client.post(url, json=body, headers=headers)
        if resp.status_code >= 400:
            raise RuntimeError(f"Gemini Embedding API error ({resp.status_code}): {resp.text[:300]}")
        payload = resp.json()

    embedding = payload.get("embedding", {})
    values = embedding.get("values")
    if not isinstance(values, list) or not values:
        raise RuntimeError("Gemini Embedding API returned empty embedding vector.")
    return [float(v) for v in values]
