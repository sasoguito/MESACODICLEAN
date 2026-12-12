from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal
from app.core.business_time import date_window, ensure_aware_utc, local_day
from app.models.business import Business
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
    por_conciliar_cents: int
    por_conciliar_count: int
    # Net cash movement on the business-local calendar day (excludes opening).
    today_cash_cents: int
    # Net cash movement in this session before today (excludes opening).
    prior_cash_cents: int


async def _session_cash_movement(
    db: AsyncSession,
    session: DaySession,
    *,
    window_end: datetime,
    created_from: datetime | None = None,
    created_to: datetime | None = None,
) -> int:
    """
    Net cash movement for the session (sales + fiado collections − expenses − refunds).

    Optional half-open filters on event timestamps: [created_from, created_to).
    When omitted, includes the whole session up to window_end (same as legacy corte).
    """
    sale_filters = [
        Sale.day_session_id == session.id,
        Sale.status == "paid",
        Sale.payment_method == "cash",
    ]
    if created_from is not None:
        sale_filters.append(Sale.created_at >= created_from)
    if created_to is not None:
        sale_filters.append(Sale.created_at < created_to)

    cash_sales = int(
        await db.scalar(
            select(func.coalesce(func.sum(Sale.total_cents), 0)).where(*sale_filters)
        )
        or 0
    )

    credit_filters = [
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
    ]
    if created_from is not None:
        credit_filters.append(Credit.paid_at >= created_from)
    if created_to is not None:
        credit_filters.append(Credit.paid_at < created_to)

    cash_credit_collections = int(
        await db.scalar(
            select(func.coalesce(func.sum(Credit.amount_cents), 0)).where(
                *credit_filters
            )
        )
        or 0
    )

    expense_filters = [
        Expense.business_id == session.business_id,
        Expense.stall_id == session.stall_id,
        Expense.payment_source == "cash",
        Expense.created_at >= session.created_at,
        Expense.created_at <= window_end,
    ]
    if created_from is not None:
        expense_filters.append(Expense.created_at >= created_from)
    if created_to is not None:
        expense_filters.append(Expense.created_at < created_to)

    cash_expenses = int(
        await db.scalar(
            select(func.coalesce(func.sum(Expense.amount_cents), 0)).where(
                *expense_filters
            )
        )
        or 0
    )

    refund_filters = [
        Sale.day_session_id == session.id,
        Sale.payment_method == "cash",
    ]
    if created_from is not None:
        refund_filters.append(SaleReturn.created_at >= created_from)
    if created_to is not None:
        refund_filters.append(SaleReturn.created_at < created_to)

    cash_refunds = int(
        await db.scalar(
            select(func.coalesce(func.sum(SaleReturn.refund_cents), 0))
            .select_from(SaleReturn)
            .join(Sale, SaleReturn.sale_id == Sale.id)
            .where(*refund_filters)
        )
        or 0
    )

    return cash_sales + cash_credit_collections - cash_expenses - cash_refunds


async def compute_expected_cents(
    db: AsyncSession, session: DaySession
) -> ExpectedCents:
    window_end = session.closed_at or datetime.now(UTC)

    business = await db.scalar(
        select(Business).where(Business.id == session.business_id)
    )
    tz_name = business.timezone if business is not None else None
    day_start, day_end = date_window(tz_name, local_day(tz_name))
    day_start = ensure_aware_utc(day_start)
    day_end = ensure_aware_utc(day_end)

    async def _paid_total(method: str) -> int:
        total = await db.scalar(
            select(func.coalesce(func.sum(Sale.total_cents), 0)).where(
                Sale.day_session_id == session.id,
                Sale.status == "paid",
                Sale.payment_method == method,
            )
        )
        return int(total or 0)

    async def _paid_codi_today() -> int:
        total = await db.scalar(
            select(func.coalesce(func.sum(Sale.total_cents), 0)).where(
                Sale.day_session_id == session.id,
                func.lower(func.trim(Sale.status)) == "paid",
                func.lower(func.trim(Sale.payment_method)) == "codi",
                Sale.created_at >= day_start,
                Sale.created_at < day_end,
            )
        )
        return int(total or 0)

    # Match Supervisar's business-local daily window for CoDi only.
    pending_codi = (
        await db.execute(
            select(
                func.count(Sale.id),
                func.coalesce(func.sum(Sale.total_cents), 0),
            ).where(
                Sale.day_session_id == session.id,
                func.lower(func.trim(Sale.payment_method)) == "codi",
                func.lower(func.trim(Sale.status)).in_(
                    ("pending", "por_conciliar", "unreconciled")
                ),
                Sale.created_at >= day_start,
                Sale.created_at < day_end,
            )
        )
    ).one()

    full_movement = await _session_cash_movement(
        db, session, window_end=window_end
    )

    today_cash = await _session_cash_movement(
        db,
        session,
        window_end=window_end,
        created_from=day_start,
        created_to=day_end,
    )
    # Remainder of session movement before today's calendar window.
    prior_cash = full_movement - today_cash

    return ExpectedCents(
        cash=session.opening_cash_cents + full_movement,
        codi=await _paid_codi_today(),
        card=await _paid_total("card"),
        por_conciliar_cents=int(pending_codi[1]),
        por_conciliar_count=int(pending_codi[0]),
        today_cash_cents=today_cash,
        prior_cash_cents=prior_cash,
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
    if payload.counted_cash_cents != expected.cash and reason is None:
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
