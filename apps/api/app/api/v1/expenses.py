import uuid
from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal
from app.api.v1.access import (
    enforce_employee_permission,
    enforce_employee_stall,
    get_stall_or_404,
)
from app.core.db import get_db
from app.models.expense import Expense
from app.schemas.expense import ExpenseCreateRequest, ExpenseOut

router = APIRouter()


@router.post("", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
async def create_expense(
    payload: ExpenseCreateRequest,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> ExpenseOut:
    stall = await get_stall_or_404(
        db,
        principal.business_id,
        payload.stall_id,
        require_active=True,
    )
    enforce_employee_stall(principal, stall.id)
    enforce_employee_permission(
        principal,
        "can_log_waste_expense",
        "SIN_PERMISO_MERMA_GASTO",
    )

    expense = Expense(
        business_id=principal.business_id,
        stall_id=stall.id,
        amount_cents=payload.amount_cents,
        concept=payload.concept,
        category=payload.category,
        payment_source=payload.payment_source,
        note=payload.note,
        created_by_user_id=principal.user.id,
    )
    db.add(expense)
    await db.commit()
    return ExpenseOut.model_validate(expense)


@router.get("", response_model=list[ExpenseOut])
async def list_expenses(
    stall_id: uuid.UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> list[ExpenseOut]:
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

    query = select(Expense).where(Expense.business_id == principal.business_id)
    if stall_id is not None:
        query = query.where(Expense.stall_id == stall_id)
    if date_from is not None:
        query = query.where(
            Expense.created_at >= datetime.combine(date_from, time.min)
        )
    if date_to is not None:
        query = query.where(
            Expense.created_at <= datetime.combine(date_to, time.max)
        )

    expenses = (
        await db.scalars(
            query.order_by(Expense.created_at.desc()).limit(limit).offset(offset)
        )
    ).all()
    return [ExpenseOut.model_validate(expense) for expense in expenses]
