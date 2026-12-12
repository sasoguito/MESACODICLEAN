import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.clabe import is_valid_clabe, normalize_clabe
from app.schemas.payment import PaymentIntentOut


class PeyApiKeyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    api_key: str = Field(min_length=8, max_length=512)
    current_password: str = Field(min_length=1, max_length=128)

    @field_validator("api_key", mode="before")
    @classmethod
    def strip_key(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class PeyWebhookSecretRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    webhook_secret: str = Field(min_length=8, max_length=512)
    current_password: str = Field(min_length=1, max_length=128)

    @field_validator("webhook_secret", mode="before")
    @classmethod
    def strip_secret(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class PeyBankAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    alias: str = Field(min_length=1, max_length=255)
    name: str = Field(min_length=1, max_length=255)
    clabe: str = Field(min_length=18, max_length=18)
    entity: Literal["PERSON", "BUSINESS"]
    tax_id: str | None = Field(default=None, min_length=12, max_length=13)
    current_password: str = Field(min_length=1, max_length=128)

    @field_validator("alias", "name", mode="before")
    @classmethod
    def strip_text(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("clabe", mode="before")
    @classmethod
    def validate_clabe(cls, value: Any) -> Any:
        if not isinstance(value, str):
            return value
        normalized = normalize_clabe(value)
        if not is_valid_clabe(normalized):
            raise ValueError("CLABE inválida: revisa los 18 dígitos y el dígito verificador")
        return normalized

    @field_validator("entity", mode="before")
    @classmethod
    def normalize_entity(cls, value: Any) -> Any:
        return value.upper() if isinstance(value, str) else value

    @field_validator("tax_id", mode="before")
    @classmethod
    def normalize_tax_id(cls, value: Any) -> Any:
        if value is None:
            return None
        if not isinstance(value, str):
            return value
        stripped = value.strip().upper()
        return stripped or None


class PeyIntegrationOut(BaseModel):
    business_id: uuid.UUID
    api_key_configured: bool
    api_key_masked: str | None
    clabe_configured: bool
    clabe_masked: str | None
    clabe_last4: str | None
    account_holder: str | None
    bank_entity: str | None
    bank_account_id: str | None
    pey_api_key_id: str | None
    codi_status: str | None
    codi_error: str | None
    webhook_configured: bool
    webhook_url: str | None
    linked: bool
    linked_at: datetime | None
    test_paid_at: datetime | None
    created_at: datetime | None
    updated_at: datetime | None


class PeyGuideStep(BaseModel):
    key: str
    title: str
    description: str
    status: Literal["done", "current", "pending", "error"]
    action: str | None = None


class PeyOnboardingStatus(BaseModel):
    state: Literal[
        "sin_conectar",
        "key_guardada",
        "clabe_pendiente",
        "clabe_activa",
        "webhook_configurado",
        "vinculado",
    ]
    state_label: str
    next_step: str | None
    title: str
    message: str
    portal_finance_url: str
    portal_developers_url: str
    pey: PeyIntegrationOut
    steps: list[PeyGuideStep]
    verification_intent: PaymentIntentOut | None = None
