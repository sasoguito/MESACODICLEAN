import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, require_owner
from app.core.db import get_db
from app.models.cash_cut import CashCut
from app.models.day_session import DaySession
from app.schemas.cash_cut import CashCutCreateRequest, CashCutOut, CashCutPreviewOut
from app.services.cash_cuts import compute_expected_cents, create_cash_cut

router = APIRouter()


@router.post("", response_model=CashCutOut, status_code=status.HTTP_201_CREATED)
async def close_with_cash_cut(
    payload: CashCutCreateRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> CashCutOut:
    cut = await create_cash_cut(db, principal, payload)
    return CashCutOut.model_validate(cut)


@router.get("/preview", response_model=CashCutPreviewOut)
async def preview_cash_cut(
    day_session_id: uuid.UUID = Query(...),
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> CashCutPreviewOut:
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
    expected = await compute_expected_cents(db, session)
    return CashCutPreviewOut(
        expected_cash_cents=expected.cash,
        expected_codi_cents=expected.codi,
        por_conciliar_cents=expected.por_conciliar_cents,
        por_conciliar_count=expected.por_conciliar_count,
        expected_card_cents=expected.card,
        opening_cash_cents=session.opening_cash_cents,
        today_cash_cents=expected.today_cash_cents,
        prior_cash_cents=expected.prior_cash_cents,
    )


@router.get("", response_model=list[CashCutOut])
async def list_cash_cuts(
    stall_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> list[CashCutOut]:
    query = select(CashCut).where(CashCut.business_id == principal.business_id)
    if stall_id is not None:
        stall = await db.scalar(
            select(DaySession.stall_id).where(
                DaySession.stall_id == stall_id,
                DaySession.business_id == principal.business_id,
            ).limit(1)
        )
        if stall is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="PUESTO_NO_ENCONTRADO",
            )
        query = query.where(CashCut.stall_id == stall_id)
    cuts = (
        await db.scalars(query.order_by(CashCut.created_at.desc()).limit(limit))
    ).all()
    return [CashCutOut.model_validate(cut) for cut in cuts]
