import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import ORMModel

PRODUCT_CATEGORIES = (
    "Comida",
    "Bebida",
    "Accesorio",
    "Ropa",
    "Electrónica",
    "Belleza",
    "Hogar",
    "Otro",
)
ProductCategory = Literal[
    "Comida",
    "Bebida",
    "Accesorio",
    "Ropa",
    "Electrónica",
    "Belleza",
    "Hogar",
    "Otro",
]


def _validate_category(value: Any) -> str | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise ValueError("La categoría no es válida")
    cleaned = value.strip()
    if cleaned not in PRODUCT_CATEGORIES:
        raise ValueError("CATEGORIA_INVALIDA")
    return cleaned


class ProductCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=255)
    price_cents: int = Field(ge=0)
    category: ProductCategory | None = None
    photo_url: str | None = Field(default=None, max_length=200_000)
    is_available: bool = True

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("category", mode="before")
    @classmethod
    def validate_category(cls, value: Any) -> str | None:
        return _validate_category(value)


class ProductUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=255)
    price_cents: int | None = Field(default=None, ge=0)
    category: ProductCategory | None = None
    photo_url: str | None = Field(default=None, max_length=200_000)
    is_available: bool | None = None

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("category", mode="before")
    @classmethod
    def validate_category(cls, value: Any) -> str | None:
        return _validate_category(value)


class ProductOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    name: str
    price_cents: int
    category: str | None
    photo_url: str | None
    is_available: bool
    archived_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
