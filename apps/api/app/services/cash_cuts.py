from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal
from app.models.cash_cut import CashCut
from app.models.credit import Credit
from app.models.day_session import DaySession
from app.models.expense import Expense
from app.models.sale import Sale
from app.models.sale_return import SaleReturn
from app.schemas.cash_cut import CashCutCreateRequest
from app.services.notifications import notify


@dataclass(frozen=True)
class ExpectedCents:
    cash: int
    codi: int
    card: int


async def compute_expected_cents(
    db: AsyncSession, session: DaySession
) -> ExpectedCents:
    window_end = session.closed_at or datetime.now(UTC)

    async def _paid_total(method: str) -> int:
        total = await db.scalar(
            select(func.coalesce(func.sum(Sale.total_cents), 0)).where(
                Sale.day_session_id == session.id,
                Sale.status == "paid",
                Sale.payment_method == method,
            )
        )
        return int(total or 0)

    cash_sales = await _paid_total("cash")
    codi_sales = await _paid_total("codi")
    card_sales = await _paid_total("card")
    # Credit sales never enter expected cash; cash collections of fiados do.
    cash_credit_collections = int(
        await db.scalar(
            select(func.coalesce(func.sum(Credit.amount_cents), 0)).where(
                Credit.business_id == session.business_id,
                Credit.status == "paid",
                Credit.collected_payment_method == "cash",
                Credit.paid_at.is_not(None),
                Credit.paid_at >= session.created_at,
                Credit.paid_at <= window_end,
                or_(
                    Credit.stall_id == session.stall_id,
                    Credit.stall_id.is_(None),
                ),
            )
        )
        or 0
    )

    cash_expenses = int(
        await db.scalar(
            select(func.coalesce(func.sum(Expense.amount_cents), 0)).where(
                Expense.business_id == session.business_id,
                Expense.stall_id == session.stall_id,
                Expense.payment_source == "cash",
                Expense.created_at >= session.created_at,
                Expense.created_at <= window_end,
            )
        )
        or 0
    )
    cash_refunds = int(
        await db.scalar(
            select(func.coalesce(func.sum(SaleReturn.refund_cents), 0))
            .select_from(SaleReturn)
            .join(Sale, SaleReturn.sale_id == Sale.id)
            .where(
                Sale.day_session_id == session.id,
                Sale.payment_method == "cash",
            )
        )
        or 0
    )

    return ExpectedCents(
        cash=(
            session.opening_cash_cents
            + cash_sales
            + cash_credit_collections
            - cash_expenses
            - cash_refunds
        ),
        codi=codi_sales,
        card=card_sales,
    )


async def create_cash_cut(
    db: AsyncSession,
    principal: Principal,
    payload: CashCutCreateRequest,
) -> CashCut:
    session = await db.scalar(
        select(DaySession)
        .where(
            DaySession.id == payload.day_session_id,
            DaySession.business_id == principal.business_id,
        )
        .with_for_update()
    )
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="SESION_NO_ENCONTRADA",
        )
    existing_cut = await db.scalar(
        select(CashCut.id).where(CashCut.day_session_id == session.id)
    )
    if existing_cut is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="CORTE_YA_EXISTE",
        )
    if session.status != "open":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="SESION_CERRADA",
        )

    expected = await compute_expected_cents(db, session)
    difference = payload.counted_cash_cents - expected.cash
    if difference == 0:
        result = "completo"
    elif difference < 0:
        result = "faltante"
    else:
        result = "sobrante"
    # Discrepancy (counted != expected) requires a non-empty reason.
    reason = (payload.reason or "").strip() or None
    if (
        payload.counted_cash_cents != expected.cash
        and reason is None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="MOTIVO_REQUERIDO",
        )

    cut = CashCut(
        business_id=principal.business_id,
        day_session_id=session.id,
        stall_id=session.stall_id,
        expected_cash_cents=expected.cash,
        expected_codi_cents=expected.codi,
        expected_card_cents=expected.card,
        counted_cash_cents=payload.counted_cash_cents,
        difference_cents=difference,
        result=result,
        reason=reason,
        closed_by_user_id=principal.user.id,
    )
    db.add(cut)

    session.status = "closed"
    session.closed_at = datetime.now(UTC)
    session.closed_by_user_id = principal.user.id

    if result == "completo":
        body = (
            f"Corte completo en el puesto. Contado ${payload.counted_cash_cents / 100:,.2f}."
        )
    elif result == "faltante":
        body = (
            f"Corte con faltante de ${abs(difference) / 100:,.2f}. "
            f"Motivo: {reason}."
        )
    else:
        body = (
            f"Corte con sobrante de ${difference / 100:,.2f}. "
            f"Motivo: {reason}."
        )
    await notify(
        db,
        business_id=principal.business_id,
        trigger="cash_cut",
        title="Corte de caja",
        body=body,
        payload={
            "cash_cut_id": str(cut.id),
            "day_session_id": str(session.id),
            "stall_id": str(session.stall_id),
            "result": result,
            "difference_cents": difference,
        },
        dedupe_key=f"cash_cut:{session.id}",
    )

    await db.commit()
    return cut
