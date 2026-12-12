import uuid
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import ORMModel


class SaleItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: uuid.UUID
    quantity: int = Field(ge=1, le=1000000)


class CreditSaleDetails(BaseModel):
    model_config = ConfigDict(extra="forbid")

    customer_name: str = Field(min_length=2, max_length=120)
    due_date: date
    note: str | None = Field(default=None, max_length=500)
    customer_phone: str | None = Field(default=None, max_length=32)

    @field_validator("customer_name", "note", "customer_phone", mode="before")
    @classmethod
    def strip_text(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class SaleCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stall_id: uuid.UUID
    day_session_id: uuid.UUID
    items: list[SaleItemRequest] = Field(min_length=1, max_length=100)
    amount_received_cents: int = Field(ge=0, le=1000000000)
    idempotency_key: str = Field(min_length=8, max_length=64)
    payment_method: Literal["cash", "codi", "credit"] = "cash"
    credit: CreditSaleDetails | None = None
    client_created_at: datetime | None = None
    offline: bool = False

    @field_validator("idempotency_key", mode="before")
    @classmethod
    def strip_key(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_unique_products(self) -> "SaleCreateRequest":
        product_ids = [item.product_id for item in self.items]
        if len(product_ids) != len(set(product_ids)):
            raise ValueError("Producto duplicado en la venta")
        if self.payment_method == "credit":
            if self.credit is None:
                raise ValueError("credit requerido para payment_method=credit")
            if self.amount_received_cents != 0:
                raise ValueError("amount_received_cents debe ser 0 en fiado")
        elif self.credit is not None:
            raise ValueError("credit solo aplica con payment_method=credit")
        return self


class SaleItemOut(ORMModel):
    id: uuid.UUID
    product_id: uuid.UUID | None
    product_name: str
    unit_price_cents: int
    quantity: int
    line_total_cents: int
    returned_quantity: int


class SaleOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    stall_id: uuid.UUID
    day_session_id: uuid.UUID
    employee_id: uuid.UUID | None
    created_by_user_id: uuid.UUID | None
    folio: str
    folio_number: int
    status: str
    payment_method: str
    subtotal_cents: int
    total_cents: int
    amount_received_cents: int
    change_cents: int
    idempotency_key: str
    is_offline: bool
    client_created_at: datetime | None
    created_at: datetime
    items: list[SaleItemOut]


class SaleReturnRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sale_item_id: uuid.UUID
    quantity: int = Field(ge=1, le=1000000)
    reason: str = Field(min_length=2, max_length=255)
    restock: bool = True

    @field_validator("reason", mode="before")
    @classmethod
    def strip_reason(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class SaleReturnOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    sale_id: uuid.UUID
    sale_item_id: uuid.UUID
    product_id: uuid.UUID | None
    stall_id: uuid.UUID
    quantity: int
    refund_cents: int
    reason: str
    restocked: bool
    created_by_user_id: uuid.UUID | None
    created_at: datetime


class SaleSyncRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sales: list[SaleCreateRequest] = Field(min_length=1, max_length=50)


class SaleSyncResult(BaseModel):
    idempotency_key: str
    status: Literal["created", "duplicate", "error"]
    sale: SaleOut | None = None
    detail: str | None = None


class SaleSyncResponse(BaseModel):
    results: list[SaleSyncResult]
