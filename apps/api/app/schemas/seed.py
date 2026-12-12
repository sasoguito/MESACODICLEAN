from pydantic import BaseModel

from app.schemas.product import ProductOut
from app.schemas.stall import StallOut


class SeedDemoResponse(BaseModel):
    stall: StallOut
    products: list[ProductOut]
    created_stalls: int
    created_products: int


class CleanupCatalogResponse(BaseModel):
    archived_products: int
