import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.common import ORMModel

EntryMode = Literal["caja", "unidad"]
BoxSize = Literal["20", "10", "5", "personalizada"]
WasteReason = Literal["roto", "vencido", "consumo_empleado", "robo", "otro"]
MovementType = Literal["entrada", "venta", "merma", "devolucion"]


class InventoryEntryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stall_id: uuid.UUID
    product_id: uuid.UUID
    mode: EntryMode
    boxes: int | None = Field(default=None, ge=1, le=10000)
    box_size: BoxSize | None = None
    box_units: int | None = Field(default=None, ge=1, le=10000)
    units: int | None = Field(default=None, ge=1, le=1000000)
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_mode_fields(self) -> "InventoryEntryRequest":
        if self.mode == "caja":
            if self.boxes is None or self.box_size is None:
                raise ValueError("En modo caja se requieren boxes y box_size")
            if self.box_size == "personalizada" and self.box_units is None:
                raise ValueError("En caja personalizada se requiere box_units")
            if self.box_size != "personalizada" and self.box_units is not None:
                raise ValueError("box_units solo aplica a caja personalizada")
            if self.units is not None:
                raise ValueError("units no aplica en modo caja")
        else:
            if self.units is None:
                raise ValueError("En modo unidad se requiere units")
            if (
                self.boxes is not None
                or self.box_size is not None
                or self.box_units is not None
            ):
                raise ValueError("Los campos de caja no aplican en modo unidad")
        return self

    def units_per_box(self) -> int:
        if self.mode == "unidad":
            return 1
        if self.box_size == "personalizada":
            return self.box_units or 0
        return int(self.box_size or 0)

    def total_units(self) -> int:
        if self.mode == "unidad":
            return self.units or 0
        return (self.boxes or 0) * self.units_per_box()


class WasteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stall_id: uuid.UUID
    product_id: uuid.UUID
    quantity: int = Field(ge=1, le=1000000)
    reason: WasteReason
    note: str | None = Field(default=None, max_length=500)


class ReturnRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stall_id: uuid.UUID
    product_id: uuid.UUID
    quantity: int = Field(ge=1, le=1000000)
    reason: str | None = Field(default=None, max_length=255)
    note: str | None = Field(default=None, max_length=500)


class InventoryMovementOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    stall_id: uuid.UUID
    product_id: uuid.UUID
    movement_type: str
    quantity_delta: int
    box_type: str | None
    boxes: int | None
    box_units: int | None
    reason: str | None
    note: str | None
    sale_id: uuid.UUID | None
    created_by_user_id: uuid.UUID | None
    actor_name: str | None = None
    created_at: datetime


class StockLevelOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    stall_id: uuid.UUID
    product_id: uuid.UUID
    quantity: int
    created_at: datetime
    updated_at: datetime


class InventoryResult(BaseModel):
    movement: InventoryMovementOut
    stock: StockLevelOut
