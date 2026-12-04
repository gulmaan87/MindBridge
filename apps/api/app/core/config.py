"""Application Configuration Module.

Reads environment variables using Pydantic Settings, providing
fail-safe defaults and runtime validation without logging secret values.
(Engineering Rules §4, Backend Project Structure §5.1)
"""

import json
from functools import lru_cache

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application runtime settings and environment variables."""

    # Core Application
    app_name: str = Field(default="MindBridge Cognitive Platform", alias="APP_NAME")
    app_env: str = Field(default="development", alias="APP_ENV")
    debug: bool = Field(default=True, alias="DEBUG")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")
    api_v1_str: str = Field(default="/api/v1", alias="API_V1_STR")

    # Server Networking & CORS
    api_host: str = Field(default="0.0.0.0", alias="API_HOST")
    api_port: int = Field(default=8000, alias="API_PORT")
    cors_origins: list[str] = Field(
        default=["http://localhost:3000", "http://127.0.0.1:3000"], alias="CORS_ORIGINS"
    )

    @field_validator("cors_origins", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: str | list[str]) -> list[str]:
        if isinstance(v, str):
            if v.strip().startswith("[") and v.strip().endswith("]"):
                try:
                    return json.loads(v)
                except json.JSONDecodeError:
                    return [
                        i.strip().strip("'\"")
                        for i in v.strip("[]").split(",")
                        if i.strip()
                    ]
            return [i.strip() for i in v.split(",") if i.strip()]
        return v

    # PostgreSQL Database
    database_url: str = Field(
        default="postgresql+asyncpg://mindbridge_user:mindbridge_dev_password@localhost:5432/mindbridge_db",
        alias="DATABASE_URL",
    )
    sync_database_url: str = Field(
        default="postgresql+psycopg2://mindbridge_user:mindbridge_dev_password@localhost:5432/mindbridge_db",
        alias="SYNC_DATABASE_URL",
    )

    # Redis Cache & Ephemeral State
    redis_url: str = Field(default="redis://localhost:6379/0", alias="REDIS_URL")

    # Security & JWT Tokens (Engineering Rules §6)
    jwt_secret_key: str = Field(
        default="dev_insecure_jwt_secret_change_me_in_production_min_32_bytes",
        alias="JWT_SECRET_KEY",
    )
    jwt_algorithm: str = Field(default="HS256", alias="JWT_ALGORITHM")
    access_token_expire_minutes: int = Field(
        default=60, alias="ACCESS_TOKEN_EXPIRE_MINUTES"
    )
    refresh_token_expire_days: int = Field(default=7, alias="REFRESH_TOKEN_EXPIRE_DAYS")

    # AI Gateway
    ai_gateway_provider: str = Field(default="mock", alias="AI_GATEWAY_PROVIDER")
    ai_gateway_api_key: str = Field(
        default="dev_dummy_api_key", alias="AI_GATEWAY_API_KEY"
    )
    ai_chat_model: str = Field(default="gpt-4o-mini", alias="AI_CHAT_MODEL")
    ai_embedding_model: str = Field(
        default="sentence-transformers/all-MiniLM-L6-v2", alias="AI_EMBEDDING_MODEL"
    )
    embedding_dimension: int = Field(default=384, alias="EMBEDDING_DIMENSION")

    # Local Small Language Model (SLM) Configuration
    slm_base_model: str = Field(
        default="Qwen/Qwen2.5-0.5B-Instruct", alias="SLM_BASE_MODEL"
    )
    slm_adapter_path: str = Field(default="", alias="SLM_ADAPTER_PATH")
    slm_device: str = Field(default="auto", alias="SLM_DEVICE")
    slm_max_new_tokens: int = Field(default=256, alias="SLM_MAX_NEW_TOKENS")
    slm_temperature: float = Field(default=0.0, alias="SLM_TEMPERATURE")
    slm_timeout_seconds: float = Field(default=30.0, alias="SLM_TIMEOUT_SECONDS")
    ai_policy_version: str = Field(default="safety-v1", alias="AI_POLICY_VERSION")
    ai_retrieval_version: str = Field(
        default="retrieval-v1", alias="AI_RETRIEVAL_VERSION"
    )
    research_anonymization_salt: str = Field(
        default="mindbridge_dev_research_salt_change_in_prod",
        alias="RESEARCH_ANONYMIZATION_SALT",
    )
    rate_limit_auth_max_attempts: int = Field(
        default=10, alias="RATE_LIMIT_AUTH_MAX_ATTEMPTS"
    )
    rate_limit_auth_window_seconds: int = Field(
        default=900, alias="RATE_LIMIT_AUTH_WINDOW_SECONDS"
    )
    rate_limit_ai_max_requests: int = Field(
        default=30, alias="RATE_LIMIT_AI_MAX_REQUESTS"
    )
    rate_limit_ai_window_seconds: int = Field(
        default=60, alias="RATE_LIMIT_AI_WINDOW_SECONDS"
    )

    @model_validator(mode="after")
    def validate_production_secrets(self) -> "Settings":
        """Enforce strict secret hygiene and security constraints in non-dev environments."""
        if self.app_env in {"production", "staging"}:
            if (
                self.jwt_secret_key
                == "dev_insecure_jwt_secret_change_me_in_production_min_32_bytes"
                or len(self.jwt_secret_key) < 32
            ):
                raise ValueError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: Production or staging environments "
                    "MUST configure a high-entropy JWT_SECRET_KEY of at least 32 characters."
                )
            if (
                self.research_anonymization_salt
                == "mindbridge_dev_research_salt_change_in_prod"
                or len(self.research_anonymization_salt) < 32
            ):
                raise ValueError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: Production or staging environments "
                    "MUST configure a unique RESEARCH_ANONYMIZATION_SALT of at least 32 characters."
                )
            if (
                self.ai_gateway_provider not in {"mock", "slm_local"}
                and self.ai_gateway_api_key == "dev_dummy_api_key"
            ):
                raise ValueError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: Production external AI provider "
                    "MUST NOT use the default dev_dummy_api_key."
                )
            if self.debug:
                raise ValueError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: DEBUG mode MUST be disabled (False) in production."
                )
        return self

    model_config = SettingsConfigDict(
        env_file=(".env", "../../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
