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


class InventoryMovement(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "inventory_movements"
    __table_args__ = (
        CheckConstraint(
            "movement_type IN ('entrada', 'venta', 'merma', 'devolucion')",
            name="type_valid",
        ),
        CheckConstraint("quantity_delta <> 0", name="quantity_delta_nonzero"),
        Index(
            "ix_inventory_movements_business_created",
            "business_id",
            "created_at",
        ),
        Index(
            "ix_inventory_movements_business_stall_created",
            "business_id",
            "stall_id",
            "created_at",
        ),
        Index(
            "ix_inventory_movements_business_product_created",
            "business_id",
            "product_id",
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
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
    )
    movement_type: Mapped[str] = mapped_column(String(16), nullable=False)
    quantity_delta: Mapped[int] = mapped_column(Integer, nullable=False)
    box_type: Mapped[str | None] = mapped_column(String(16))
    boxes: Mapped[int | None] = mapped_column(Integer)
    box_units: Mapped[int | None] = mapped_column(Integer)
    reason: Mapped[str | None] = mapped_column(String(255))
    note: Mapped[str | None] = mapped_column(String(500))
    sale_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("sales.id", ondelete="SET NULL"),
    )
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="SET NULL"),
    )
