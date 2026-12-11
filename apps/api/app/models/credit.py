from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.business import Business
    from app.models.stall import Stall


class Credit(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Fiado sencillo: cliente con saldo pendiente o pagado."""

    __tablename__ = "credits"
    __table_args__ = (
        CheckConstraint("status IN ('pending', 'paid')", name="status_valid"),
        CheckConstraint("amount_cents > 0", name="amount_positive"),
        Index("ix_credits_business_status", "business_id", "status", "created_at"),
    )

    business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False
    )
    stall_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("stalls.id", ondelete="SET NULL")
    )
    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending", server_default="pending"
    )
    note: Mapped[str | None] = mapped_column(String(500))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    business: Mapped[Business] = relationship("Business")
    stall: Mapped[Stall | None] = relationship("Stall")
