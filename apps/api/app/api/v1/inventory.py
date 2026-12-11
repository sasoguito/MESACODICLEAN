import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal
from app.api.v1.access import (
    enforce_employee_permission,
    enforce_employee_stall,
    get_product_or_404,
    get_stall_or_404,
)
from app.core.db import get_db
from app.models.business import Business
from app.models.inventory_movement import InventoryMovement
from app.models.stock_level import StockLevel
from app.schemas.inventory import (
    InventoryEntryRequest,
    InventoryMovementOut,
    InventoryResult,
    MovementType,
    ReturnRequest,
    StockLevelOut,
    WasteRequest,
)
from app.services.inventory_actors import movement_out, movements_out
from app.services.stock_alerts import local_day, notify_sold_out

router = APIRouter()


async def _get_stock_for_update(
    db: AsyncSession,
    business_id: uuid.UUID,
    stall_id: uuid.UUID,
    product_id: uuid.UUID,
) -> StockLevel | None:
    return await db.scalar(
        select(StockLevel)
        .where(
            StockLevel.business_id == business_id,
            StockLevel.stall_id == stall_id,
            StockLevel.product_id == product_id,
        )
        .with_for_update()
    )


async def _add_stock(
    db: AsyncSession,
    business_id: uuid.UUID,
    stall_id: uuid.UUID,
    product_id: uuid.UUID,
    quantity: int,
) -> StockLevel:
    stock = await _get_stock_for_update(db, business_id, stall_id, product_id)
    if stock is None:
        stock = StockLevel(
            business_id=business_id,
            stall_id=stall_id,
            product_id=product_id,
            quantity=quantity,
        )
        db.add(stock)
        await db.flush()
    else:
        stock.quantity += quantity
    return stock


@router.post(
    "/entries",
    response_model=InventoryResult,
    status_code=status.HTTP_201_CREATED,
)
async def register_entry(
    payload: InventoryEntryRequest,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> InventoryResult:
    stall = await get_stall_or_404(
        db,
        principal.business_id,
        payload.stall_id,
        require_active=True,
    )
    await get_product_or_404(db, principal.business_id, payload.product_id)
    enforce_employee_stall(principal, stall.id)
    enforce_employee_permission(
        principal,
        "can_log_merchandise",
        "SIN_PERMISO_MERCANCIA",
    )

    total_units = payload.total_units()
    stock = await _add_stock(
        db,
        principal.business_id,
        stall.id,
        payload.product_id,
        total_units,
    )
    if payload.mode == "unidad":
        box_type: str | None = "unidad"
        boxes = None
        box_units = 1
    else:
        box_type = payload.box_size
        boxes = payload.boxes
        box_units = payload.units_per_box()

    movement = InventoryMovement(
        business_id=principal.business_id,
        stall_id=stall.id,
        product_id=payload.product_id,
        movement_type="entrada",
        quantity_delta=total_units,
        box_type=box_type,
        boxes=boxes,
        box_units=box_units,
        note=payload.note,
        created_by_user_id=principal.user.id,
    )
    db.add(movement)
    await db.commit()
    return InventoryResult(
        movement=await movement_out(db, movement),
        stock=StockLevelOut.model_validate(stock),
    )


@router.post("/waste", response_model=InventoryResult)
async def register_waste(
    payload: WasteRequest,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> InventoryResult:
    stall = await get_stall_or_404(
        db,
        principal.business_id,
        payload.stall_id,
        require_active=True,
    )
    product = await get_product_or_404(
        db, principal.business_id, payload.product_id
    )
    enforce_employee_stall(principal, stall.id)
    enforce_employee_permission(
        principal,
        "can_log_waste_expense",
        "SIN_PERMISO_MERMA_GASTO",
    )

    stock = await _get_stock_for_update(
        db,
        principal.business_id,
        stall.id,
        payload.product_id,
    )
    if stock is None or stock.quantity < payload.quantity:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="STOCK_INSUFICIENTE",
        )

    stock.quantity -= payload.quantity
    business = await db.get(Business, principal.business_id)
    await notify_sold_out(
        db,
        business_id=principal.business_id,
        stall_id=stall.id,
        stall_name=stall.name,
        product_id=product.id,
        product_name=product.name,
        remaining=stock.quantity,
        day=local_day(business.timezone if business is not None else None),
    )
    movement = InventoryMovement(
        business_id=principal.business_id,
        stall_id=stall.id,
        product_id=payload.product_id,
        movement_type="merma",
        quantity_delta=-payload.quantity,
        reason=payload.reason,
        note=payload.note,
        created_by_user_id=principal.user.id,
    )
    db.add(movement)
    await db.commit()
    return InventoryResult(
        movement=await movement_out(db, movement),
        stock=StockLevelOut.model_validate(stock),
    )


@router.post("/returns", response_model=InventoryResult)
async def register_return(
    payload: ReturnRequest,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> InventoryResult:
    stall = await get_stall_or_404(
        db,
        principal.business_id,
        payload.stall_id,
        require_active=True,
    )
    await get_product_or_404(db, principal.business_id, payload.product_id)
    enforce_employee_stall(principal, stall.id)
    enforce_employee_permission(principal, "can_sell", "SIN_PERMISO_VENTA")

    stock = await _add_stock(
        db,
        principal.business_id,
        stall.id,
        payload.product_id,
        payload.quantity,
    )
    movement = InventoryMovement(
        business_id=principal.business_id,
        stall_id=stall.id,
        product_id=payload.product_id,
        movement_type="devolucion",
        quantity_delta=payload.quantity,
        reason=payload.reason,
        note=payload.note,
        created_by_user_id=principal.user.id,
    )
    db.add(movement)
    await db.commit()
    return InventoryResult(
        movement=await movement_out(db, movement),
        stock=StockLevelOut.model_validate(stock),
    )


@router.get("/movements", response_model=list[InventoryMovementOut])
async def list_movements(
    stall_id: uuid.UUID | None = Query(default=None),
    product_id: uuid.UUID | None = Query(default=None),
    movement_type: MovementType | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> list[InventoryMovementOut]:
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

    query = select(InventoryMovement).where(
        InventoryMovement.business_id == principal.business_id
    )
    if stall_id is not None:
        query = query.where(InventoryMovement.stall_id == stall_id)
    if product_id is not None:
        query = query.where(InventoryMovement.product_id == product_id)
    if movement_type is not None:
        query = query.where(InventoryMovement.movement_type == movement_type)

    movements = list(
        await db.scalars(
            query.order_by(InventoryMovement.created_at.desc()).limit(limit).offset(offset)
        )
    )
    return await movements_out(db, movements)
