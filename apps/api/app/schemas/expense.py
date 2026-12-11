import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import ORMModel

ExpensePaymentSource = Literal["cash", "transfer"]


class ExpenseCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stall_id: uuid.UUID
    amount_cents: int = Field(gt=0, le=100000000)
    concept: str = Field(min_length=2, max_length=255)
    category: str | None = Field(default=None, max_length=64)
    payment_source: ExpensePaymentSource = "cash"
    note: str | None = Field(default=None, max_length=500)

    @field_validator("concept", "category", "note", mode="before")
    @classmethod
    def strip_text(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class ExpenseOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    stall_id: uuid.UUID
    amount_cents: int
    concept: str
    category: str | None
    payment_source: str
    note: str | None
    created_by_user_id: uuid.UUID | None
    created_at: datetime
    updated_at: datetime
