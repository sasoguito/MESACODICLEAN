import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal, require_owner
from app.api.v1.access import get_stall_or_404
from app.core.db import get_db
from app.models.credit import Credit
from app.schemas.credit import CreditCreateRequest, CreditOut, CreditPayRequest

router = APIRouter()


@router.post("", response_model=CreditOut, status_code=status.HTTP_201_CREATED)
async def create_credit(
    payload: CreditCreateRequest,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> CreditOut:
    if payload.stall_id is not None:
        await get_stall_or_404(db, principal.business_id, payload.stall_id)
    credit = Credit(
        business_id=principal.business_id,
        stall_id=payload.stall_id,
        customer_name=payload.customer_name,
        customer_phone=payload.customer_phone,
        amount_cents=payload.amount_cents,
        due_date=payload.due_date,
        note=payload.note,
        status="pending",
    )
    db.add(credit)
    await db.commit()
    return CreditOut.model_validate(credit)


@router.get("", response_model=list[CreditOut])
async def list_credits(
    status_filter: str | None = Query(default="pending", alias="status"),
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> list[CreditOut]:
    query = select(Credit).where(Credit.business_id == principal.business_id)
    if status_filter in {"pending", "paid"}:
        query = query.where(Credit.status == status_filter)
    rows = (
        await db.scalars(query.order_by(Credit.due_date.asc(), Credit.created_at.desc()))
    ).all()
    return [CreditOut.model_validate(row) for row in rows]


@router.post("/{credit_id}/pay", response_model=CreditOut)
async def mark_credit_paid(
    credit_id: uuid.UUID,
    payload: CreditPayRequest = Body(default_factory=CreditPayRequest),
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> CreditOut:
    body = payload
    credit = await db.get(Credit, credit_id)
    if credit is None or credit.business_id != principal.business_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="FIADO_NO_ENCONTRADO",
        )
    if credit.status == "paid":
        if (
            body.idempotency_key is not None
            and credit.pay_idempotency_key is not None
            and body.idempotency_key != credit.pay_idempotency_key
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="IDEMPOTENCIA_CONFLICTO",
            )
        return CreditOut.model_validate(credit)

    credit.status = "paid"
    credit.paid_at = datetime.now(UTC)
    credit.collected_payment_method = body.payment_method
    if body.idempotency_key is not None:
        credit.pay_idempotency_key = body.idempotency_key
    await db.commit()
    return CreditOut.model_validate(credit)
