from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Sale(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "sales"
    __table_args__ = (
        UniqueConstraint(
            "business_id",
            "idempotency_key",
            name="sale_business_idempotency",
        ),
        UniqueConstraint(
            "business_id",
            "folio_number",
            name="sale_business_folio_number",
        ),
        UniqueConstraint("business_id", "folio", name="sale_business_folio"),
        CheckConstraint(
            "status IN ('pending', 'paid', 'por_conciliar', 'cancelled')",
            name="status_valid",
        ),
        CheckConstraint(
            "payment_method IN ('cash', 'codi', 'card', 'credit')",
            name="payment_method_valid",
        ),
        CheckConstraint("folio_number >= 1", name="folio_number_positive"),
        CheckConstraint("subtotal_cents >= 0", name="subtotal_non_negative"),
        CheckConstraint("total_cents >= 0", name="total_non_negative"),
        CheckConstraint(
            "amount_received_cents >= 0",
            name="received_non_negative",
        ),
        CheckConstraint(
            "("
            "payment_method = 'credit' AND amount_received_cents = 0 AND change_cents = 0"
            ") OR ("
            "payment_method != 'credit' AND change_cents >= 0 "
            "AND change_cents = amount_received_cents - total_cents"
            ")",
            name="change_rules",
        ),
        CheckConstraint(
            "total_cents = subtotal_cents",
            name="total_matches_subtotal",
        ),
        Index("ix_sales_business_created", "business_id", "created_at"),
        Index(
            "ix_sales_business_stall_created",
            "business_id",
            "stall_id",
            "created_at",
        ),
        Index(
            "ix_sales_business_session_created",
            "business_id",
            "day_session_id",
            "created_at",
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
    day_session_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("day_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    employee_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("employees.id", ondelete="SET NULL"),
    )
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    folio: Mapped[str] = mapped_column(String(16), nullable=False)
    folio_number: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="paid", server_default="paid"
    )
    payment_method: Mapped[str] = mapped_column(
        String(16), nullable=False, default="cash", server_default="cash"
    )
    subtotal_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    total_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    amount_received_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    change_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(64), nullable=False)
    request_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    is_offline: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    client_created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    items: Mapped[list[SaleItem]] = relationship(
        back_populates="sale",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="SaleItem.id",
    )


class SaleItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "sale_items"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint(
            "unit_price_cents >= 0",
            name="unit_price_non_negative",
        ),
        CheckConstraint(
            "line_total_cents >= 0",
            name="line_total_non_negative",
        ),
        CheckConstraint(
            "returned_quantity >= 0 AND returned_quantity <= quantity",
            name="returned_quantity_valid",
        ),
        Index("ix_sale_items_business_sale", "business_id", "sale_id"),
        Index("ix_sale_items_business_product", "business_id", "product_id"),
    )

    business_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("businesses.id", ondelete="CASCADE"),
        nullable=False,
    )
    sale_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("sales.id", ondelete="CASCADE"),
        nullable=False,
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("products.id", ondelete="SET NULL"),
    )
    product_name: Mapped[str] = mapped_column(String(255), nullable=False)
    unit_price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    line_total_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    returned_quantity: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )

    sale: Mapped[Sale] = relationship(back_populates="items")
