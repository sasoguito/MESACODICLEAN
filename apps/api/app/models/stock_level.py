from __future__ import annotations

import uuid

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class StockLevel(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "stock_levels"
    __table_args__ = (
        UniqueConstraint("stall_id", "product_id", name="stall_product"),
        CheckConstraint("quantity >= 0", name="quantity_non_negative"),
        Index("ix_stock_levels_business_created", "business_id", "created_at"),
        Index("ix_stock_levels_business_stall", "business_id", "stall_id"),
        Index("ix_stock_levels_business_product", "business_id", "product_id"),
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
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
    )
    quantity: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
