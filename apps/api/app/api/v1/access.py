import uuid

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal
from app.models.product import Product
from app.models.stall import Stall


async def get_stall_or_404(
    db: AsyncSession,
    business_id: uuid.UUID,
    stall_id: uuid.UUID,
    *,
    require_active: bool = False,
) -> Stall:
    stall = await db.get(Stall, stall_id)
    if stall is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PUESTO_NO_ENCONTRADO",
        )
    if stall.business_id != business_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="NEGOCIO_AJENO",
        )
    if require_active and not stall.is_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PUESTO_INACTIVO",
        )
    return stall


async def get_product_or_404(
    db: AsyncSession,
    business_id: uuid.UUID,
    product_id: uuid.UUID,
) -> Product:
    product = await db.get(Product, product_id)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PRODUCTO_NO_ENCONTRADO",
        )
    if product.business_id != business_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="NEGOCIO_AJENO",
        )
    return product


def enforce_employee_stall(principal: Principal, stall_id: uuid.UUID) -> None:
    if principal.role != "employee":
        return
    employee = principal.employee
    if employee is None or employee.default_stall_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="EMPLEADO_SIN_PUESTO",
        )
    if employee.default_stall_id != stall_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SOLO_PUESTO_ASIGNADO",
        )


def enforce_employee_permission(
    principal: Principal,
    attribute: str,
    code: str,
) -> None:
    if principal.role == "owner":
        return
    employee = principal.employee
    if employee is None or not getattr(employee, attribute, False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=code,
        )
