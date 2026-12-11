from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, CheckConstraint, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.employee import Employee
    from app.models.stall import Stall
    from app.models.user import User


class Business(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "businesses"
    __table_args__ = (
        CheckConstraint("mode IN ('solo', 'colaborativo')", name="mode_valid"),
        Index("ix_businesses_created_at", "created_at"),
    )

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    mode: Mapped[str] = mapped_column(String(16), nullable=False, default="solo")
    owner_name: Mapped[str] = mapped_column(String(255), nullable=False)
    owner_phone: Mapped[str] = mapped_column(String(20), nullable=False)
    backup_phone: Mapped[str | None] = mapped_column(String(20))
    photo_url: Mapped[str | None] = mapped_column(Text)
    street: Mapped[str | None] = mapped_column(String(255))
    state: Mapped[str | None] = mapped_column(String(128))
    colony: Mapped[str | None] = mapped_column(String(255))
    municipality: Mapped[str | None] = mapped_column(String(255))
    postal_code: Mapped[str | None] = mapped_column(String(10))
    reference: Mapped[str | None] = mapped_column(String(255))
    whatsapp_number: Mapped[str | None] = mapped_column(String(512))
    whatsapp_api_token: Mapped[str | None] = mapped_column(String(1024))
    business_phone: Mapped[str | None] = mapped_column(String(20))
    schedule: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    timezone: Mapped[str] = mapped_column(
        String(64), nullable=False, default="America/Mexico_City"
    )

    users: Mapped[list[User]] = relationship(
        "User", back_populates="business", cascade="all, delete-orphan"
    )
    employees: Mapped[list[Employee]] = relationship(
        "Employee", back_populates="business", cascade="all, delete-orphan"
    )
    stalls: Mapped[list[Stall]] = relationship(
        "Stall", back_populates="business", cascade="all, delete-orphan"
    )
