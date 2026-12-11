from functools import lru_cache
from typing import Literal

from pydantic import AliasChoices, Field, ValidationInfo, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        populate_by_name=True,
    )

    app_name: str = "MESA API"
    app_version: str = "0.1.0"
    environment: Literal["development", "test", "production"] = "development"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    database_url: str = "sqlite+aiosqlite:///./mesa_dev.db"
    sql_echo: bool = False

    jwt_secret: str = "dev-only-change-me-please-32-bytes-min"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 30
    refresh_token_days: int = 30

    cors_origins: str = "http://localhost:8081,http://localhost:19006"

    redis_url: str | None = None
    rate_limit_login_attempts: int = 10
    rate_limit_window_seconds: int = 60

    app_base_url: str = "http://127.0.0.1:8000"

    encryption_key: str = ""

    pey_api_base_url: str = "https://api.pey.mx"
    pey_timeout_seconds: float = 15.0
    pey_qr_expiration_seconds: int = 360
    pey_webhook_tolerance_seconds: int = 300
    pey_poll_interval_seconds: int = 5

    whatsapp_token: str = ""
    whatsapp_phone_number_id: str = Field(
        default="",
        validation_alias=AliasChoices(
            "WHATSAPP_PHONE_NUMBER_ID",
            "WHATSAPP_PHONE_ID",
        ),
    )
    whatsapp_verify_token: str = ""
    whatsapp_app_secret: str = ""
    whatsapp_api_version: str = "v21.0"
    attendance_cron_secret: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @field_validator("cors_origins")
    @classmethod
    def production_cors_only(cls, value: str, info: ValidationInfo) -> str:
        environment = info.data.get("environment", "development")
        if environment != "production":
            return value
        origins = [origin.strip() for origin in value.split(",") if origin.strip()]
        allowed = [
            origin
            for origin in origins
            if origin.startswith("https://")
            and "localhost" not in origin
            and "127.0.0.1" not in origin
            and origin != "*"
        ]
        if not allowed:
            raise ValueError("CORS_ORIGINS must be the production https domain")
        return ",".join(allowed)

    @field_validator("database_url")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        if value.startswith("postgres://"):
            return "postgresql+asyncpg://" + value.removeprefix("postgres://")
        if value.startswith("postgresql://"):
            return "postgresql+asyncpg://" + value.removeprefix("postgresql://")
        return value

    @field_validator("jwt_secret")
    @classmethod
    def validate_jwt_secret(cls, value: str, info: ValidationInfo) -> str:
        environment = info.data.get("environment", "development")
        if environment == "production" and (
            len(value) < 32 or value.startswith("dev-only")
        ):
            raise ValueError("JWT_SECRET must be a strong value in production")
        return value

    @field_validator("encryption_key")
    @classmethod
    def validate_encryption_key(cls, value: str, info: ValidationInfo) -> str:
        environment = info.data.get("environment", "development")
        if environment == "production" and len(value.strip()) < 32:
            raise ValueError("ENCRYPTION_KEY must be a strong value in production")
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
