import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import Principal, get_current_principal
from app.api.v1.access import enforce_employee_stall, get_stall_or_404
from app.core.db import get_db
from app.models.business import Business
from app.models.day_session import DaySession
from app.models.sale import Sale
from app.schemas.sale import (
    SaleCreateRequest,
    SaleOut,
    SaleReturnOut,
    SaleReturnRequest,
    SaleSyncRequest,
    SaleSyncResponse,
    SaleSyncResult,
)
from app.services.sales import create_cash_sale, register_sale_return

router = APIRouter()


def _naive_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is not None:
        return value.astimezone(UTC).replace(tzinfo=None)
    return value


def _employee_stall_id(principal: Principal) -> uuid.UUID | None:
    if principal.role != "employee":
        return None
    employee = principal.employee
    if employee is None or employee.default_stall_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="EMPLEADO_SIN_PUESTO",
        )
    return employee.default_stall_id


async def _refresh_principal(
    db: AsyncSession,
    principal: Principal,
) -> None:
    await db.refresh(principal.user)
    if principal.employee is not None:
        await db.refresh(principal.employee)


async def _reject_supervisor_owner(db: AsyncSession, principal: Principal) -> None:
    """Dueño en modo colaborativo solo supervisa: no puede crear ventas."""
    if principal.role != "owner":
        return
    business = await db.get(Business, principal.business_id)
    if business is not None and business.mode == "colaborativo":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="ERROR_DUENO_NO_VENDE",
        )


@router.post("", response_model=SaleOut, status_code=status.HTTP_201_CREATED)
async def create_sale(
    payload: SaleCreateRequest,
    response: Response,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> SaleOut:
    await _reject_supervisor_owner(db, principal)
    sale, created = await create_cash_sale(db, principal, payload)
    if not created:
        response.status_code = status.HTTP_200_OK
    return SaleOut.model_validate(sale)


@router.post("/sync", response_model=SaleSyncResponse)
async def sync_offline_sales(
    payload: SaleSyncRequest,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> SaleSyncResponse:
    await _reject_supervisor_owner(db, principal)
    results: list[SaleSyncResult] = []
    for sale_payload in payload.sales:
        try:
            sale, created = await create_cash_sale(
                db,
                principal,
                sale_payload,
                force_offline=True,
            )
            results.append(
                SaleSyncResult(
                    idempotency_key=sale_payload.idempotency_key,
                    status="created" if created else "duplicate",
                    sale=SaleOut.model_validate(sale),
                )
            )
        except HTTPException as exc:
            await db.rollback()
            await _refresh_principal(db, principal)
            detail = exc.detail if isinstance(exc.detail, str) else "ERROR_VENTA"
            results.append(
                SaleSyncResult(
                    idempotency_key=sale_payload.idempotency_key,
                    status="error",
                    detail=detail,
                )
            )
    return SaleSyncResponse(results=results)


@router.get("", response_model=list[SaleOut])
async def list_sales(
    stall_id: uuid.UUID | None = Query(default=None),
    day_session_id: uuid.UUID | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> list[SaleOut]:
    employee_stall_id = _employee_stall_id(principal)
    if employee_stall_id is not None:
        if stall_id is not None and stall_id != employee_stall_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="SOLO_PUESTO_ASIGNADO",
            )
        stall_id = employee_stall_id
    elif stall_id is not None:
        await get_stall_or_404(db, principal.business_id, stall_id)

    query = select(Sale).options(selectinload(Sale.items)).where(
        Sale.business_id == principal.business_id
    )

    if stall_id is not None:
        query = query.where(Sale.stall_id == stall_id)

    if day_session_id is not None:
        session = await db.scalar(
            select(DaySession).where(
                DaySession.id == day_session_id,
                DaySession.business_id == principal.business_id,
            )
        )
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="SESION_NO_ENCONTRADA",
            )
        if stall_id is not None and session.stall_id != stall_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="SESION_NO_ENCONTRADA",
            )
        query = query.where(Sale.day_session_id == session.id)

    from_value = _naive_utc(date_from)
    to_value = _naive_utc(date_to)
    if from_value is not None and to_value is not None and from_value > to_value:
        raise HTTPException(
            status_code=422,
            detail="RANGO_FECHAS_INVALIDO",
        )
    if from_value is not None:
        query = query.where(Sale.created_at >= from_value)
    if to_value is not None:
        query = query.where(Sale.created_at <= to_value)

    query = query.order_by(Sale.created_at.desc(), Sale.folio_number.desc())
    sales = (await db.scalars(query.limit(limit).offset(offset))).all()
    return [SaleOut.model_validate(sale) for sale in sales]


@router.get("/{sale_id}", response_model=SaleOut)
async def get_sale(
    sale_id: uuid.UUID,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> SaleOut:
    sale = await db.scalar(
        select(Sale)
        .options(selectinload(Sale.items))
        .where(
            Sale.id == sale_id,
            Sale.business_id == principal.business_id,
        )
    )
    if sale is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="VENTA_NO_ENCONTRADA",
        )
    enforce_employee_stall(principal, sale.stall_id)
    return SaleOut.model_validate(sale)


@router.post(
    "/{sale_id}/returns",
    response_model=SaleReturnOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_sale_return(
    sale_id: uuid.UUID,
    payload: SaleReturnRequest,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> SaleReturnOut:
    sale_return = await register_sale_return(db, principal, sale_id, payload)
    return SaleReturnOut.model_validate(sale_return)
