from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.business import Business
    from app.models.sale import Sale
    from app.models.stall import Stall


class Credit(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Fiado: manual o ligado a una venta (`sale_id`)."""

    __tablename__ = "credits"
    __table_args__ = (
        CheckConstraint("status IN ('pending', 'paid')", name="status_valid"),
        CheckConstraint("amount_cents > 0", name="amount_positive"),
        CheckConstraint(
            "collected_payment_method IS NULL OR "
            "collected_payment_method IN ('cash', 'codi')",
            name="collected_payment_method_valid",
        ),
        Index("ix_credits_business_status", "business_id", "status", "created_at"),
        Index("ix_credits_business_sale", "business_id", "sale_id"),
    )

    business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False
    )
    stall_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("stalls.id", ondelete="SET NULL")
    )
    sale_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("sales.id", ondelete="SET NULL")
    )
    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    customer_phone: Mapped[str | None] = mapped_column(String(32))
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending", server_default="pending"
    )
    note: Mapped[str | None] = mapped_column(String(500))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    collected_payment_method: Mapped[str | None] = mapped_column(String(16))
    pay_idempotency_key: Mapped[str | None] = mapped_column(String(64))

    business: Mapped[Business] = relationship("Business")
    stall: Mapped[Stall | None] = relationship("Stall")
    sale: Mapped[Sale | None] = relationship("Sale")
