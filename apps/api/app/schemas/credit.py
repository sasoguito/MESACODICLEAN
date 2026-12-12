import uuid
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import ORMModel


class CreditCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    customer_name: str = Field(min_length=2, max_length=120)
    amount_cents: int = Field(gt=0, le=100_000_000)
    due_date: date
    stall_id: uuid.UUID | None = None
    note: str | None = Field(default=None, max_length=500)
    customer_phone: str | None = Field(default=None, max_length=32)

    @field_validator("customer_name", "note", "customer_phone", mode="before")
    @classmethod
    def strip_text(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class CreditPayRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    payment_method: Literal["cash", "codi"] = "cash"
    idempotency_key: str | None = Field(default=None, min_length=8, max_length=64)

    @field_validator("idempotency_key", mode="before")
    @classmethod
    def strip_key(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class CreditOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    stall_id: uuid.UUID | None
    sale_id: uuid.UUID | None = None
    customer_name: str
    customer_phone: str | None = None
    amount_cents: int
    due_date: date
    status: Literal["pending", "paid"]
    note: str | None
    paid_at: datetime | None
    collected_payment_method: str | None = None
    created_at: datetime
    updated_at: datetime
