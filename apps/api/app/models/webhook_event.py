from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class WebhookEvent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "webhook_events"
    __table_args__ = (
        UniqueConstraint("webhook_id", name="webhook_id"),
        UniqueConstraint("transaction_id", name="transaction_id"),
        CheckConstraint(
            "status IN ('received', 'processed', 'duplicate', 'orphan', "
            "'mismatch', 'ignored')",
            name="status_valid",
        ),
        CheckConstraint("source IN ('webhook', 'poll')", name="source_valid"),
        CheckConstraint(
            "amount_cents IS NULL OR amount_cents >= 0",
            name="amount_non_negative",
        ),
        Index("ix_webhook_events_business_created", "business_id", "created_at"),
    )

    business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("businesses.id", ondelete="CASCADE"),
        nullable=False,
    )
    payment_intent_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("payment_intents.id", ondelete="SET NULL"),
    )
    sale_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("sales.id", ondelete="SET NULL"),
    )
    webhook_id: Mapped[str | None] = mapped_column(String(128))
    transaction_id: Mapped[str | None] = mapped_column(String(64))
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    codi_qr_id: Mapped[str | None] = mapped_column(String(64))
    amount_cents: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    source: Mapped[str] = mapped_column(
        String(16), nullable=False, default="webhook", server_default="webhook"
    )
    signature_valid: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    delivery_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default="1"
    )
    processed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
    )
