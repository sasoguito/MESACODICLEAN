import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal
from app.api.v1.access import (
    enforce_employee_permission,
    enforce_employee_stall,
    get_stall_or_404,
)
from app.core.db import get_db
from app.models.day_session import DaySession
from app.schemas.day_session import DaySessionOpenRequest, DaySessionOut

router = APIRouter()


@router.post("", response_model=DaySessionOut, status_code=status.HTTP_201_CREATED)
async def open_day_session(
    payload: DaySessionOpenRequest,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> DaySessionOut:
    stall = await get_stall_or_404(
        db,
        principal.business_id,
        payload.stall_id,
        require_active=True,
    )
    enforce_employee_stall(principal, stall.id)
    enforce_employee_permission(principal, "can_sell", "SIN_PERMISO_VENTA")

    existing = await db.scalar(
        select(DaySession).where(
            DaySession.business_id == principal.business_id,
            DaySession.stall_id == stall.id,
            DaySession.status == "open",
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="SESION_YA_ABIERTA",
        )

    session = DaySession(
        business_id=principal.business_id,
        stall_id=stall.id,
        status="open",
        opening_cash_cents=payload.opening_cash_cents,
        opened_by_user_id=principal.user.id,
    )
    db.add(session)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="SESION_YA_ABIERTA",
        ) from exc
    return DaySessionOut.model_validate(session)


@router.get("/current", response_model=list[DaySessionOut])
async def list_current_sessions(
    stall_id: uuid.UUID | None = Query(default=None),
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> list[DaySessionOut]:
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

    query = select(DaySession).where(
        DaySession.business_id == principal.business_id,
        DaySession.status == "open",
    )
    if stall_id is not None:
        query = query.where(DaySession.stall_id == stall_id)

    sessions = (await db.scalars(query.order_by(DaySession.created_at))).all()
    return [DaySessionOut.model_validate(session) for session in sessions]


@router.post("/{session_id}/close", response_model=DaySessionOut)
async def close_day_session(
    session_id: uuid.UUID,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> DaySessionOut:
    session = await db.scalar(
        select(DaySession)
        .where(
            DaySession.id == session_id,
            DaySession.business_id == principal.business_id,
        )
        .with_for_update()
    )
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="SESION_NO_ENCONTRADA",
        )
    enforce_employee_stall(principal, session.stall_id)
    enforce_employee_permission(principal, "can_sell", "SIN_PERMISO_VENTA")

    if session.status != "open":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="SESION_CERRADA",
        )

    session.status = "closed"
    session.closed_at = datetime.now(UTC)
    session.closed_by_user_id = principal.user.id
    await db.commit()
    return DaySessionOut.model_validate(session)
