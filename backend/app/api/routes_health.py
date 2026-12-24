"""Health, protected Prometheus metrics, and non-secret runtime readiness summary."""

from datetime import UTC, datetime
from pathlib import Path

from fastapi import APIRouter, Depends, Response
from prometheus_client import CONTENT_TYPE_LATEST, Counter, generate_latest

from app.core.config import get_settings
from app.core.db_postgres import is_postgres_configured
from app.core.observability import _langfuse_configured
from app.core.security import verify_metrics_auth
from app.models.schemas import HealthResponse
from app.services.gemini_client import is_gemini_configured
from app.services.speech_recognition import WhisperProvider

router = APIRouter(tags=["health"])

HEALTH_CHECKS_TOTAL = Counter(
    "signbridge_health_checks_total",
    "Total number of /health endpoint invocations",
)


def _is_configured(val: str | None) -> bool:
    return bool(val and "change-me" not in val and "xxxxxxxx" not in val)


@router.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """Return service liveness metadata."""
    settings = get_settings()
    HEALTH_CHECKS_TOTAL.inc()
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        stage="phase-3-ready" if is_postgres_configured() else "phase-3-local",
        timestamp=datetime.now(UTC),
    )


@router.get("/api/analytics/summary")
async def analytics_summary() -> dict[str, object]:
    """Return non-secret runtime capability readiness flags for the Analytics dashboard."""
    settings = get_settings()
    onnx_ready = Path(settings.isl_onnx_model_path).exists()
    shap_json_ready = (Path(settings.shap_auditor_path).parent / "shap_auditor_trees.json").exists()
    whisper_ready = WhisperProvider().is_available()
    return {
        "timestamp": datetime.now(UTC).isoformat(),
        "version": settings.app_version,
        "environment": settings.app_env,
        "services": {
            "postgresql": is_postgres_configured(),
            "neo4j": _is_configured(settings.neo4j_uri) and _is_configured(settings.neo4j_password),
            "pinecone": _is_configured(settings.pinecone_api_key),
            "gemini": is_gemini_configured(),
            "langfuse": _langfuse_configured(),
            "whisper_speech": whisper_ready,
            "onnx_model": onnx_ready,
            "shap_json_trees": shap_json_ready,
        },
        "models": {
            "fast": settings.gemini_model_fast,
            "reasoning": settings.gemini_model_reasoning,
            "embedding": settings.gemini_embedding_model,
        },
    }


@router.get("/metrics")
async def metrics(_auth: None = Depends(verify_metrics_auth)) -> Response:
    """Expose Prometheus-compatible application metrics (protected in production)."""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
