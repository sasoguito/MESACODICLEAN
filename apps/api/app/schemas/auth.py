import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.phone import normalize_mx_phone, normalize_optional_mx_phone
from app.schemas.business import BusinessOut
from app.schemas.common import ORMModel
from app.schemas.employee import EmployeeOut


class OwnerRegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    business_name: str = Field(min_length=2, max_length=255)
    mode: Literal["solo", "colaborativo"] = "solo"
    owner_name: str = Field(min_length=2, max_length=255)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    owner_phone: str
    backup_phone: str | None = None
    photo_url: str | None = Field(default=None, max_length=200_000)
    street: str | None = Field(default=None, max_length=255)
    state: str | None = Field(default=None, max_length=128)
    colony: str | None = Field(default=None, max_length=255)
    municipality: str | None = Field(default=None, max_length=255)
    postal_code: str | None = Field(default=None, max_length=10)
    reference: str | None = Field(default=None, max_length=255)
    whatsapp_number: str | None = None
    business_phone: str | None = None
    schedule: dict[str, Any] | None = None
    timezone: str = Field(default="America/Mexico_City", max_length=64)

    @field_validator("business_name", "owner_name", mode="before")
    @classmethod
    def strip_names(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: Any) -> Any:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("owner_phone", mode="before")
    @classmethod
    def normalize_owner_phone(cls, value: Any) -> str:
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


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: Any) -> Any:
        return value.strip().lower() if isinstance(value, str) else value


class EmployeeLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=5, max_length=64)

    @field_validator("code", mode="before")
    @classmethod
    def normalize_code(cls, value: Any) -> Any:
        if not isinstance(value, str):
            return value
        # Quita espacios internos/externos y unifica mayúsculas.
        return "".join(value.split()).upper()


class RefreshRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    refresh_token: str = Field(min_length=20, max_length=512)


class LogoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    refresh_token: str = Field(min_length=20, max_length=512)


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)
    # Optional: identify the session to keep; other refresh tokens are revoked.
    refresh_token: str | None = Field(default=None, min_length=20, max_length=512)


class UpdateMeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr | None = None
    current_password: str = Field(min_length=1, max_length=128)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: Any) -> Any:
        return value.strip().lower() if isinstance(value, str) else value


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int


class UserOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    email: str | None
    role: str
    employee_id: uuid.UUID | None
    is_active: bool
    created_at: datetime


class AuthResponse(TokenPair):
    user: UserOut
    business: BusinessOut
    employee: EmployeeOut | None = None


class MeResponse(BaseModel):
    user: UserOut
    business: BusinessOut
    employee: EmployeeOut | None = None
