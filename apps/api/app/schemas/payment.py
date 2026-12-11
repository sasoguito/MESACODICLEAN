import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import ORMModel
from app.schemas.sale import SaleItemRequest, SaleOut


class CodiIntentCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sale_id: uuid.UUID | None = None
    stall_id: uuid.UUID | None = None
    day_session_id: uuid.UUID | None = None
    items: list[SaleItemRequest] | None = Field(default=None, max_length=100)
    idempotency_key: str | None = Field(default=None, min_length=8, max_length=64)
    client_created_at: datetime | None = None

    @field_validator("idempotency_key", mode="before")
    @classmethod
    def strip_key(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_mode(self) -> "CodiIntentCreateRequest":
        if self.sale_id is not None:
            if any(
                value is not None
                for value in (
                    self.stall_id,
                    self.day_session_id,
                    self.items,
                    self.idempotency_key,
                )
            ):
                raise ValueError(
                    "sale_id no se combina con stall_id, day_session_id, items "
                    "ni idempotency_key"
                )
            return self

        required = {
            "stall_id": self.stall_id,
            "day_session_id": self.day_session_id,
            "items": self.items,
            "idempotency_key": self.idempotency_key,
        }
        missing = [name for name, value in required.items() if value is None]
        if missing:
            raise ValueError(
                f"Faltan campos para crear el cobro: {', '.join(missing)}"
            )
        if not self.items:
            raise ValueError("La venta debe tener al menos un producto")

        product_ids = [item.product_id for item in self.items]
        if len(product_ids) != len(set(product_ids)):
            raise ValueError("Producto duplicado en la venta")
        return self


class PaymentIntentOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    sale_id: uuid.UUID | None
    purpose: str
    method: str
    status: str
    amount_cents: int
    provider_qr_id: str
    qr_string: str
    qr_image_base64: str | None
    num_ref: str
    expires_at: datetime
    paid_at: datetime | None
    last_checked_at: datetime | None
    verified_via: str | None
    provider_transaction_id: str | None
    tracking_key: str | None = None
    created_at: datetime
    sale_status: str | None = None


class CodiIntentResponse(BaseModel):
    sale: SaleOut | None
    intent: PaymentIntentOut
