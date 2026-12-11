from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Attendance(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "attendance"
    __table_args__ = (
        CheckConstraint(
            "status IN ('present', 'late', 'absent', 'covered')",
            name="status_valid",
        ),
        Index("uq_attendance_employee_date", "employee_id", "work_date", unique=True),
        Index("ix_attendance_business_date", "business_id", "work_date"),
        Index("ix_attendance_business_created", "business_id", "created_at"),
    )

    business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("businesses.id", ondelete="CASCADE"),
        nullable=False,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    stall_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("stalls.id", ondelete="SET NULL"),
    )
    work_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="present", server_default="present"
    )
    checked_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    covered_by_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("employees.id", ondelete="SET NULL"),
    )
