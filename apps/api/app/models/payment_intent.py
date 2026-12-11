from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.sale import Sale


class PaymentIntent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "payment_intents"
    __table_args__ = (
        UniqueConstraint("business_id", "num_ref", name="business_num_ref"),
        UniqueConstraint("provider_qr_id", name="provider_qr_id"),
        UniqueConstraint("sale_id", name="sale"),
        CheckConstraint(
            "purpose IN ('sale', 'verification')",
            name="purpose_valid",
        ),
        CheckConstraint("method IN ('codi')", name="method_valid"),
        CheckConstraint(
            "status IN ('created', 'awaiting', 'paid', 'expired', "
            "'mismatch', 'por_conciliar')",
            name="status_valid",
        ),
        CheckConstraint("amount_cents >= 0", name="amount_non_negative"),
        Index(
            "ix_payment_intents_business_created",
            "business_id",
            "created_at",
        ),
        Index(
            "ix_payment_intents_business_sale",
            "business_id",
            "sale_id",
        ),
    )

    business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("businesses.id", ondelete="CASCADE"),
        nullable=False,
    )
    sale_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("sales.id", ondelete="CASCADE"),
    )
    purpose: Mapped[str] = mapped_column(
        String(16), nullable=False, default="sale", server_default="sale"
    )
    method: Mapped[str] = mapped_column(
        String(16), nullable=False, default="codi", server_default="codi"
    )
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="awaiting", server_default="awaiting"
    )
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    provider_qr_id: Mapped[str] = mapped_column(String(64), nullable=False)
    qr_string: Mapped[str] = mapped_column(Text, nullable=False)
    qr_image_base64: Mapped[str | None] = mapped_column(Text)
    num_ref: Mapped[str] = mapped_column(String(7), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verified_via: Mapped[str | None] = mapped_column(String(16))
    provider_transaction_id: Mapped[str | None] = mapped_column(String(64))
    tracking_key: Mapped[str | None] = mapped_column(String(128))
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="SET NULL"),
    )

    sale: Mapped[Sale | None] = relationship("Sale", lazy="selectin")
