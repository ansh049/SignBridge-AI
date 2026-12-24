"""Application settings loaded from environment variables."""

from __future__ import annotations

import secrets
from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

_PLACEHOLDER_MARKERS = ("change-me", "placeholder", "example", "default-secret")


class Settings(BaseSettings):
    """Typed runtime configuration for SignBridge AI."""

    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = Field(default="SignBridge AI")
    app_env: str = Field(default="development")
    app_version: str = Field(default="0.1.0")
    log_level: str = Field(default="INFO")
    allowed_origins: str = Field(default="http://localhost:3000")

    # Security & staff auth
    jwt_secret_key: str = Field(default_factory=lambda: secrets.token_hex(32))
    jwt_algorithm: str = Field(default="HS256")
    jwt_issuer: str = Field(default="signbridge-ai")
    jwt_audience: str = Field(default="signbridge-staff")
    jwt_ttl_minutes: int = Field(default=480, ge=5, le=1440)
    staff_admin_id: str = Field(default="OFF-ADMIN")
    staff_admin_password: str | None = Field(default=None)
    hitl_webhook_secret: str = Field(default="")
    metrics_token: str | None = Field(default=None)

    # HITL lifecycle
    draft_expiry_minutes: int = Field(default=30, ge=1, le=1440)
    db_auto_create_tables: bool = Field(default=False)

    # WebSocket hardening limits
    ws_max_message_bytes: int = Field(default=262_144, ge=4096, le=1_048_576)
    ws_max_frames_per_msg: int = Field(default=60, ge=15, le=120)
    ws_max_messages_per_min: int = Field(default=180, ge=10, le=1200)

    # Databases
    database_url: str | None = Field(default=None)
    mongodb_uri: str | None = Field(default=None)
    mongodb_db_name: str = Field(default="signbridge_logs")

    # Hybrid GraphRAG
    neo4j_uri: str | None = Field(default=None)
    neo4j_username: str | None = Field(default=None)
    neo4j_password: str | None = Field(default=None)
    pinecone_api_key: str | None = Field(default=None)
    pinecone_index_name: str = Field(default="signbridge-policies")

    # Google ADK / Gemini
    gemini_api_key: str | None = Field(default=None)
    google_api_key: str | None = Field(default=None)
    gemini_model_fast: str = Field(default="gemini-helium")
    gemini_model_reasoning: str = Field(default="gemini-helium")
    gemini_embedding_model: str = Field(default="gemini-embedding-2")

    # Observability
    langfuse_public_key: str | None = Field(default=None)
    langfuse_secret_key: str | None = Field(default=None)
    langfuse_host: str = Field(default="https://cloud.langfuse.com")

    # n8n HITL
    n8n_webhook_url: str | None = Field(default=None)
    n8n_callback_base_url: str = Field(default="http://localhost:8000")

    # ML artifacts
    isl_onnx_model_path: str = Field(default="../ml/exports/isl_model.onnx")
    isl_label_map_path: str = Field(default="../ml/exports/label_map.json")
    shap_auditor_path: str = Field(default="../ml/exports/shap_auditor.joblib")

    @property
    def is_production(self) -> bool:
        return self.app_env.strip().lower() == "production"

    @property
    def effective_gemini_api_key(self) -> str | None:
        return self.gemini_api_key or self.google_api_key

    @property
    def cors_origins(self) -> list[str]:
        """Parse comma-separated CORS origins, rejecting wildcard in production."""
        origins = [origin.strip().rstrip("/") for origin in self.allowed_origins.split(",") if origin.strip()]
        if self.is_production:
            return [o for o in origins if o != "*"]
        return origins

    def validate_production_secrets(self) -> None:
        """Fail closed at startup if production secrets are missing or weak."""
        if not self.is_production:
            return

        def _is_weak(value: str | None, min_len: int) -> bool:
            if not value or len(value.strip()) < min_len:
                return True
            lowered = value.strip().lower()
            return any(marker in lowered for marker in _PLACEHOLDER_MARKERS)

        errors: list[str] = []
        if _is_weak(self.jwt_secret_key, 32):
            errors.append("JWT_SECRET_KEY must be set to a strong secret (>= 32 chars).")
        if _is_weak(self.hitl_webhook_secret, 16):
            errors.append("HITL_WEBHOOK_SECRET must be set to a strong secret (>= 16 chars).")
        if not self.cors_origins:
            errors.append("ALLOWED_ORIGINS must specify explicit HTTPS origin(s) in production.")
        if self.jwt_algorithm.upper() != "HS256":
            errors.append("JWT_ALGORITHM must be HS256.")

        if errors:
            raise RuntimeError("Production security configuration invalid: " + " ".join(errors))


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
