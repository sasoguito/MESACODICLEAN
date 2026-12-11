from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class DaySession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "day_sessions"
    __table_args__ = (
        CheckConstraint("status IN ('open', 'closed')", name="status_valid"),
        CheckConstraint(
            "opening_cash_cents >= 0",
            name="opening_cash_non_negative",
        ),
        Index("ix_day_sessions_business_created", "business_id", "created_at"),
        Index(
            "ix_day_sessions_business_stall_created",
            "business_id",
            "stall_id",
            "created_at",
        ),
        Index(
            "uq_day_sessions_open_stall",
            "stall_id",
            unique=True,
            postgresql_where=text("status = 'open'"),
            sqlite_where=text("status = 'open'"),
        ),
    )

    business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("businesses.id", ondelete="CASCADE"),
        nullable=False,
    )
    stall_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("stalls.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="open", server_default="open"
    )
    opening_cash_cents: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    opened_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    closed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
