import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, require_owner
from app.core.db import get_db
from app.models.cash_cut import CashCut
from app.models.day_session import DaySession
from app.schemas.cash_cut import CashCutCreateRequest, CashCutOut
from app.services.cash_cuts import create_cash_cut

router = APIRouter()


@router.post("", response_model=CashCutOut, status_code=status.HTTP_201_CREATED)
async def close_with_cash_cut(
    payload: CashCutCreateRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> CashCutOut:
    cut = await create_cash_cut(db, principal, payload)
    return CashCutOut.model_validate(cut)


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
