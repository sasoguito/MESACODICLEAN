import uuid
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.common import ORMModel


class AttendanceRespondRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    work_date: date | None = None
    response: Literal["yes", "no", "late"]


class AttendanceCheckInRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    work_date: date | None = None


class AttendanceCoverRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    covered_by_employee_id: uuid.UUID


class AttendanceOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    employee_id: uuid.UUID
    stall_id: uuid.UUID | None
    work_date: date
    status: str
    checked_in_at: datetime | None
    covered_by_employee_id: uuid.UUID | None
    created_at: datetime
    updated_at: datetime


class AttendanceListResponse(BaseModel):
    items: list[AttendanceOut]


class CoverageOut(BaseModel):
    attendance: AttendanceOut
    coverage_url: str | None = None
    coverage_payload: dict[str, Any] | None = None
