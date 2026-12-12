import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import ORMModel


class CashCutCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day_session_id: uuid.UUID
    counted_cash_cents: int = Field(ge=0, le=1_000_000_000)
    reason: str | None = Field(default=None, max_length=500)

    @field_validator("reason", mode="before")
    @classmethod
    def blank_reason_to_none(cls, value: Any) -> Any:
        if isinstance(value, str) and not value.strip():
            return None
        return value


class CashCutPreviewOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_cash_cents: int
    expected_codi_cents: int
    por_conciliar_cents: int
    por_conciliar_count: int
    expected_card_cents: int
    opening_cash_cents: int
    # Cash movement on the business-local calendar day (excludes opening/fondo).
    today_cash_cents: int
    # Cash movement in this open session from previous calendar days (excludes opening).
    prior_cash_cents: int


class CashCutOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    day_session_id: uuid.UUID
    stall_id: uuid.UUID
    expected_cash_cents: int
    expected_codi_cents: int
    expected_card_cents: int
    counted_cash_cents: int
    difference_cents: int
    result: str
    reason: str | None
    closed_by_user_id: uuid.UUID | None
    created_at: datetime
