"""Application settings loaded from environment variables."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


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

    # Security
    jwt_secret_key: str = Field(default="change-me-in-production")
    jwt_algorithm: str = Field(default="HS256")
    hitl_webhook_secret: str = Field(default="change-me-in-production")

    # Databases (populated in Stages 7 & 10)
    database_url: str | None = Field(default=None)
    mongodb_uri: str | None = Field(default=None)
    mongodb_db_name: str = Field(default="signbridge_logs")

    # Hybrid GraphRAG (populated in Stages 7 & 8)
    neo4j_uri: str | None = Field(default=None)
    neo4j_username: str | None = Field(default=None)
    neo4j_password: str | None = Field(default=None)
    pinecone_api_key: str | None = Field(default=None)
    pinecone_index_name: str = Field(default="signbridge-policies")

    # Google ADK / Gemini (populated in Stage 9)
    google_api_key: str | None = Field(default=None)
    gemini_model_fast: str = Field(default="gemini-2.0-flash")
    gemini_model_reasoning: str = Field(default="gemini-2.0-flash")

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
    def cors_origins(self) -> list[str]:
        """Parse comma-separated CORS origins."""
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
