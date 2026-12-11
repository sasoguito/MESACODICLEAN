import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal
from app.api.v1.access import get_product_or_404, get_stall_or_404
from app.core.db import get_db
from app.models.stock_level import StockLevel
from app.schemas.inventory import StockLevelOut

router = APIRouter()


@router.get("", response_model=list[StockLevelOut])
async def list_stock(
    stall_id: uuid.UUID | None = Query(default=None),
    product_id: uuid.UUID | None = Query(default=None),
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> list[StockLevelOut]:
    if principal.role == "employee":
        default_stall_id = (
            principal.employee.default_stall_id if principal.employee else None
        )
        if default_stall_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="EMPLEADO_SIN_PUESTO",
            )
        if stall_id is not None and stall_id != default_stall_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="SOLO_PUESTO_ASIGNADO",
            )
        stall_id = default_stall_id
    elif stall_id is not None:
        await get_stall_or_404(db, principal.business_id, stall_id)

    if product_id is not None:
        await get_product_or_404(db, principal.business_id, product_id)

    query = select(StockLevel).where(StockLevel.business_id == principal.business_id)
    if stall_id is not None:
        query = query.where(StockLevel.stall_id == stall_id)
    if product_id is not None:
        query = query.where(StockLevel.product_id == product_id)

    stock_levels = (
        await db.scalars(query.order_by(StockLevel.created_at))
    ).all()
    return [StockLevelOut.model_validate(level) for level in stock_levels]
