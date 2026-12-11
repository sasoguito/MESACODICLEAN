from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Notification(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "notifications"
    __table_args__ = (
        CheckConstraint(
            "trigger IN ('daily_report', 'codi_reconciled', 'codi_not_received', "
            "'employee_no_go', 'product_sold_out', 'stock_low', 'attendance_untrusted', "
            "'afternoon_summary', 'attendance', 'checkin', 'cash_cut')",
            name="trigger_valid",
        ),
        CheckConstraint("channel IN ('inbox', 'whatsapp')", name="channel_valid"),
        CheckConstraint(
            "status IN ('pending', 'read', 'sent', 'failed')",
            name="status_valid",
        ),
        CheckConstraint("attempts >= 0", name="attempts_non_negative"),
        Index("uq_notifications_dedupe", "dedupe_key", unique=True),
        Index("ix_notifications_business_created", "business_id", "created_at"),
        Index(
            "ix_notifications_business_channel",
            "business_id",
            "channel",
            "created_at",
        ),
    )

    business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("businesses.id", ondelete="CASCADE"),
        nullable=False,
    )
    trigger: Mapped[str] = mapped_column(String(32), nullable=False)
    channel: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    body: Mapped[str] = mapped_column(String(1000), nullable=False)
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    dedupe_key: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending", server_default="pending"
    )
    attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
