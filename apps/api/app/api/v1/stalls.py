import uuid

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal, require_owner
from app.api.v1.access import enforce_employee_stall, get_stall_or_404
from app.core.db import get_db
from app.models.stall import Stall
from app.schemas.stall import StallCreateRequest, StallOut, StallUpdateRequest

router = APIRouter()


@router.post("", response_model=StallOut, status_code=status.HTTP_201_CREATED)
async def create_stall(
    payload: StallCreateRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> StallOut:
    stall = Stall(
        business_id=principal.business_id,
        name=payload.name,
        address=payload.address,
        schedule=payload.schedule,
    )
    db.add(stall)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PUESTO_DUPLICADO",
        ) from exc
    return StallOut.model_validate(stall)


@router.get("", response_model=list[StallOut])
async def list_stalls(
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> list[StallOut]:
    query = select(Stall).where(Stall.business_id == principal.business_id)
    if principal.role == "employee":
        default_stall_id = (
            principal.employee.default_stall_id if principal.employee else None
        )
        if default_stall_id is None:
            return []
        query = query.where(Stall.id == default_stall_id)
    stalls = (await db.scalars(query.order_by(Stall.name))).all()
    return [StallOut.model_validate(stall) for stall in stalls]


@router.get("/{stall_id}", response_model=StallOut)
async def get_stall(
    stall_id: uuid.UUID,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> StallOut:
    stall = await get_stall_or_404(db, principal.business_id, stall_id)
    enforce_employee_stall(principal, stall.id)
    return StallOut.model_validate(stall)


@router.patch("/{stall_id}", response_model=StallOut)
async def update_stall(
    stall_id: uuid.UUID,
    payload: StallUpdateRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> StallOut:
    stall = await get_stall_or_404(db, principal.business_id, stall_id)
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is None:
        raise HTTPException(status_code=422, detail="NOMBRE_REQUERIDO")
    if "is_active" in data and data["is_active"] is None:
        raise HTTPException(status_code=422, detail="ACTIVO_REQUERIDO")

    for field, value in data.items():
        setattr(stall, field, value)

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PUESTO_DUPLICADO",
        ) from exc
    return StallOut.model_validate(stall)


@router.delete("/{stall_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deactivate_stall(
    stall_id: uuid.UUID,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> Response:
    stall = await get_stall_or_404(db, principal.business_id, stall_id)
    stall.is_active = False
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
