from __future__ import annotations

import uuid

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    String,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class CashCut(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "cash_cuts"
    __table_args__ = (
        CheckConstraint("expected_cash_cents >= 0", name="expected_cash_non_negative"),
        CheckConstraint("expected_codi_cents >= 0", name="expected_codi_non_negative"),
        CheckConstraint("expected_card_cents >= 0", name="expected_card_non_negative"),
        CheckConstraint("counted_cash_cents >= 0", name="counted_cash_non_negative"),
        CheckConstraint(
            "result IN ('completo', 'faltante', 'sobrante')",
            name="result_valid",
        ),
        Index("uq_cash_cuts_session", "day_session_id", unique=True),
        Index("ix_cash_cuts_business_created", "business_id", "created_at"),
        Index(
            "ix_cash_cuts_business_stall_created",
            "business_id",
            "stall_id",
            "created_at",
        ),
    )

    business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("businesses.id", ondelete="CASCADE"),
        nullable=False,
    )
    day_session_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("day_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    stall_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("stalls.id", ondelete="CASCADE"),
        nullable=False,
    )
    expected_cash_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    expected_codi_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    expected_card_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    counted_cash_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    difference_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    result: Mapped[str] = mapped_column(String(16), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(500))
    closed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="SET NULL"),
    )
