"""FastAPI application entrypoint for SignBridge AI."""

from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.api.routes_auth import router as auth_router
from app.api.routes_copilot import router as copilot_router
from app.api.routes_health import router as health_router
from app.api.routes_hitl import router as hitl_router
from app.api.routes_speech import router as speech_router
from app.api.routes_translate import router as translate_router
from app.api.ws_sign import router as ws_sign_router
from app.core.config import get_settings
from app.core.db_postgres import dispose_engine, init_schema, is_postgres_configured
from app.core.logging import configure_logging
from app.core.observability import flush_langfuse
from app.core.rate_limit import limiter
from app.services.graphrag_retriever import close_neo4j_driver

settings = get_settings()
configure_logging(settings.log_level)
logger = logging.getLogger("signbridge.main")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    """Manage application startup validation, optional schema creation, and clean shutdown."""
    settings.validate_production_secrets()
    if settings.is_production and not is_postgres_configured():
        logger.warning(
            "DATABASE_URL is not configured in production; HITL endpoints require PostgreSQL for durability."
        )
    if settings.db_auto_create_tables and is_postgres_configured():
        await init_schema()
        logger.info("Initialized relational schema via SQLAlchemy metadata.")
    logger.info(
        "Starting %s v%s (env=%s, postgres=%s)",
        settings.app_name,
        settings.app_version,
        settings.app_env,
        is_postgres_configured(),
    )
    yield
    close_neo4j_driver()
    flush_langfuse()
    await dispose_engine()
    logger.info("Shutting down %s", settings.app_name)


app = FastAPI(
    title=f"{settings.app_name} API",
    version=settings.app_version,
    description="Two-way Indian Sign Language (ISL) Accessibility Copilot backend.",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID", "X-HITL-Secret"],
    expose_headers=["X-Request-ID"],
)


@app.middleware("http")
async def security_and_request_id_middleware(request: Request, call_next):
    """Attach X-Request-ID and baseline browser security headers."""
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))[:64]
    request.state.request_id = request_id
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"
    if settings.is_production:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Return a consistent JSON error payload for unhandled exceptions."""
    request_id = getattr(request.state, "request_id", None)
    logger.exception("Unhandled error request_id=%s err=%s", request_id, exc)
    return JSONResponse(
        status_code=500,
        content={
            "error": "internal_server_error",
            "detail": "An unexpected error occurred.",
            "request_id": request_id,
        },
    )


app.include_router(health_router)
app.include_router(auth_router)
app.include_router(translate_router)
app.include_router(copilot_router)
app.include_router(hitl_router)
app.include_router(speech_router)
app.include_router(ws_sign_router)
