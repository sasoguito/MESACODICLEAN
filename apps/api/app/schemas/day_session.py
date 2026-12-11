import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import ORMModel


class DaySessionOpenRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stall_id: uuid.UUID
    opening_cash_cents: int = Field(default=0, ge=0, le=100000000)


class DaySessionOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    stall_id: uuid.UUID
    status: str
    opening_cash_cents: int
    opened_by_user_id: uuid.UUID | None
    closed_by_user_id: uuid.UUID | None
    closed_at: datetime | None
    created_at: datetime
    updated_at: datetime
