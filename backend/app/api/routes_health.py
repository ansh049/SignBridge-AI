"""Health and Prometheus metrics endpoints."""

from datetime import UTC, datetime

from fastapi import APIRouter, Response
from prometheus_client import CONTENT_TYPE_LATEST, Counter, generate_latest

from app.core.config import get_settings
from app.models.schemas import HealthResponse

router = APIRouter(tags=["health"])

HEALTH_CHECKS_TOTAL = Counter(
    "signbridge_health_checks_total",
    "Total number of /health endpoint invocations",
)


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
        stage="stage-1-scaffold",
        timestamp=datetime.now(UTC),
    )


@router.get("/metrics")
async def metrics() -> Response:
    """Expose Prometheus-compatible application metrics."""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
