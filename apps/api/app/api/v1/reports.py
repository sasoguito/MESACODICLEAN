from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, require_owner
from app.core.business_time import local_day
from app.core.db import get_db
from app.models.business import Business
from app.schemas.report import DailyReportRequest, ReportSummaryOut
from app.services.reports import (
    PERIODS,
    build_daily_report,
    build_summary,
    render_csv,
)

router = APIRouter()


async def _get_business(
    principal: Principal, db: AsyncSession
) -> Business:
    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )
    return business


def _validate_period(period: str) -> str:
    if period not in PERIODS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="PERIODO_INVALIDO",
        )
    return period


@router.get("/summary", response_model=ReportSummaryOut)
async def get_summary(
    period: str = Query(default="today"),
    compare: bool = Query(default=False),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> ReportSummaryOut:
    business = await _get_business(principal, db)
    if (date_from is None) ^ (date_to is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="RANGO_INCOMPLETO",
        )
    if date_from is not None and date_to is not None and date_to < date_from:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="RANGO_INVALIDO",
        )
    period_value = "custom" if date_from is not None else _validate_period(period)
    try:
        return await build_summary(
            db,
            business,
            period_value,
            compare,
            date_from=date_from,
            date_to=date_to,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="RANGO_INVALIDO",
        ) from exc


@router.get("/export.csv", response_class=PlainTextResponse)
async def export_csv(
    period: str = Query(default="today"),
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PlainTextResponse:
    business = await _get_business(principal, db)
    content = await render_csv(db, business, _validate_period(period))
    day = local_day(business.timezone)
    filename = f"mesa-reporte-{period}-{day.isoformat()}.csv"
    return PlainTextResponse(
        content,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"'
        },
    )


@router.post("/daily", response_model=ReportSummaryOut)
async def generate_daily_report(
    payload: DailyReportRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> ReportSummaryOut:
    business = await _get_business(principal, db)
    day = payload.report_date or local_day(business.timezone)
    summary, _rows = await build_daily_report(db, business, day)
    await db.commit()
    return summary
