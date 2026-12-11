import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.phone import normalize_mx_phone, normalize_optional_mx_phone
from app.schemas.common import ORMModel

PeyStatus = Literal["disconnected", "pending_clabe", "ready"]


class BusinessOut(ORMModel):
    id: uuid.UUID
    name: str
    mode: str
    owner_name: str
    owner_phone: str
    backup_phone: str | None
    photo_url: str | None
    street: str | None
    state: str | None
    colony: str | None
    municipality: str | None
    postal_code: str | None
    reference: str | None
    business_phone: str | None
    schedule: dict[str, Any] | None
    timezone: str
    codi_ready: bool = False
    pey_status: PeyStatus = "disconnected"
    created_at: datetime
    updated_at: datetime


class WhatsAppConnectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    whatsapp_number: str
    whatsapp_api_token: str = Field(min_length=10, max_length=1024)

    @field_validator("whatsapp_number", mode="before")
    @classmethod
    def normalize_whatsapp(cls, value: Any) -> str:
        if not isinstance(value, str):
            raise ValueError("El teléfono no es válido")
        return normalize_mx_phone(value)

    @field_validator("whatsapp_api_token", mode="before")
    @classmethod
    def strip_token(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class WhatsAppContactOut(BaseModel):
    name: str
    phone: str
    nickname: str


class WhatsAppStatusOut(BaseModel):
    configured: bool
    whatsapp_number_masked: str | None
    contacts: list[WhatsAppContactOut]


class BusinessUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=255)
    mode: Literal["solo", "colaborativo"] | None = None
    owner_name: str | None = Field(default=None, min_length=2, max_length=255)
    owner_phone: str | None = None
    backup_phone: str | None = None
    photo_url: str | None = Field(default=None, max_length=200_000)
    street: str | None = Field(default=None, max_length=255)
    state: str | None = Field(default=None, max_length=128)
    colony: str | None = Field(default=None, max_length=255)
    municipality: str | None = Field(default=None, max_length=255)
    postal_code: str | None = Field(default=None, max_length=10)
    reference: str | None = Field(default=None, max_length=255)
    whatsapp_number: str | None = None
    whatsapp_api_token: str | None = Field(default=None, max_length=1024)
    business_phone: str | None = None
    schedule: dict[str, Any] | None = None
    timezone: str | None = Field(default=None, min_length=1, max_length=64)

    @field_validator("name", "owner_name", mode="before")
    @classmethod
    def strip_names(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("owner_phone", mode="before")
    @classmethod
    def normalize_owner_phone(cls, value: Any) -> str | None:
        if value is None or value == "":
            return None
        if not isinstance(value, str):
            raise ValueError("El teléfono no es válido")
        return normalize_mx_phone(value)

    @field_validator("backup_phone", "business_phone", "whatsapp_number", mode="before")
    @classmethod
    def normalize_optional_phone(cls, value: Any) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("El teléfono no es válido")
        return normalize_optional_mx_phone(value)
