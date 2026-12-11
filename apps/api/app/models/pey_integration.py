from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class PeyIntegration(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "pey_integrations"
    __table_args__ = (
        UniqueConstraint("business_id", name="business"),
        UniqueConstraint("webhook_token", name="webhook_token"),
        CheckConstraint(
            "codi_status IS NULL OR codi_status IN "
            "('PENDING', 'PROCESSING', 'ACTIVE', 'ERROR')",
            name="codi_status_valid",
        ),
        CheckConstraint(
            "bank_entity IS NULL OR bank_entity IN ('PERSON', 'BUSINESS')",
            name="bank_entity_valid",
        ),
        Index("ix_pey_integrations_business_created", "business_id", "created_at"),
    )

    business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("businesses.id", ondelete="CASCADE"),
        nullable=False,
    )
    api_key_enc: Mapped[str | None] = mapped_column(Text)
    api_key_last4: Mapped[str | None] = mapped_column(String(4))
    pey_api_key_id: Mapped[str | None] = mapped_column(String(64))
    webhook_secret_enc: Mapped[str | None] = mapped_column(Text)
    webhook_token: Mapped[str] = mapped_column(String(64), nullable=False)
    bank_account_id: Mapped[str | None] = mapped_column(String(64))
    clabe_enc: Mapped[str | None] = mapped_column(Text)
    clabe_last4: Mapped[str | None] = mapped_column(String(4))
    account_holder: Mapped[str | None] = mapped_column(String(255))
    bank_entity: Mapped[str | None] = mapped_column(String(16))
    tax_id: Mapped[str | None] = mapped_column(String(13))
    codi_status: Mapped[str | None] = mapped_column(String(16))
    codi_error: Mapped[str | None] = mapped_column(String(500))
    linked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    test_paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
