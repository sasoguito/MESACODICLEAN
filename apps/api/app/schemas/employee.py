import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.phone import normalize_mx_phone, normalize_optional_mx_phone
from app.schemas.common import ORMModel


class EmployeeCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=255)
    nickname: str = Field(min_length=2, max_length=32)
    phone: str
    backup_phone: str | None = None
    address: str | None = Field(default=None, max_length=500)
    emergency_contact: str | None = Field(default=None, max_length=255)
    photo_url: str | None = Field(default=None, max_length=200_000)
    whatsapp_number: str | None = None
    default_stall_id: uuid.UUID | None = None
    can_sell: bool = True
    can_log_waste_expense: bool = True
    can_log_merchandise: bool = False
    is_trusted: bool = True

    @field_validator("full_name", "nickname", mode="before")
    @classmethod
    def strip_names(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("phone", mode="before")
    @classmethod
    def normalize_phone(cls, value: Any) -> str:
        if not isinstance(value, str):
            raise ValueError("El teléfono no es válido")
        return normalize_mx_phone(value)

    @field_validator("backup_phone", "whatsapp_number", mode="before")
    @classmethod
    def normalize_backup_phone(cls, value: Any) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("El teléfono no es válido")
        return normalize_optional_mx_phone(value)


class EmployeeUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=255)
    nickname: str | None = Field(default=None, min_length=2, max_length=32)
    phone: str | None = None
    backup_phone: str | None = None
    address: str | None = Field(default=None, max_length=500)
    emergency_contact: str | None = Field(default=None, max_length=255)
    photo_url: str | None = Field(default=None, max_length=200_000)
    whatsapp_number: str | None = None
    default_stall_id: uuid.UUID | None = None
    can_sell: bool | None = None
    can_log_waste_expense: bool | None = None
    can_log_merchandise: bool | None = None
    is_trusted: bool | None = None

    @field_validator("full_name", "nickname", mode="before")
    @classmethod
    def strip_names(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("phone", mode="before")
    @classmethod
    def normalize_phone(cls, value: Any) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("El teléfono no es válido")
        return normalize_mx_phone(value)

    @field_validator("backup_phone", "whatsapp_number", mode="before")
    @classmethod
    def normalize_backup_phone(cls, value: Any) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("El teléfono no es válido")
        return normalize_optional_mx_phone(value)


class EmployeeOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    full_name: str
    nickname: str
    phone: str
    backup_phone: str | None
    address: str | None
    emergency_contact: str | None
    photo_url: str | None
    default_stall_id: uuid.UUID | None
    can_sell: bool
    can_log_waste_expense: bool
    can_log_merchandise: bool
    is_trusted: bool
    code: str
    status: str
    updated_by_user_id: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime


class EmployeeCreatedOut(EmployeeOut):
    invite_token: str
    invite_url: str
