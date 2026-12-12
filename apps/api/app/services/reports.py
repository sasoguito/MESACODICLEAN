from __future__ import annotations

import csv
import io
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.business_time import (
    DEFAULT_TZ,
    PERIOD_CUSTOM,
    PERIOD_MONTH,
    PERIOD_TODAY,
    PERIOD_WEEK,
    PERIOD_YESTERDAY,
    PERIODS,
    custom_date_window,
    date_window,
    ensure_aware_utc,
    period_window,
)
from app.models.business import Business
from app.models.cash_cut import CashCut
from app.models.employee import Employee
from app.models.expense import Expense
from app.models.inventory_movement import InventoryMovement
from app.models.notification import Notification
from app.models.product import Product
from app.models.sale import Sale, SaleItem
from app.models.stall import Stall
from app.models.stock_level import StockLevel
from app.schemas.report import (
    ExpensesBlock,
    GroupTotal,
    PeriodComparison,
    ProductTotal,
    ReportSummaryOut,
    SalesBlock,
    SoldOutItem,
    WasteBlock,
)
from app.services.notifications import notify

__all__ = [
    "PERIODS",
    "PERIOD_CUSTOM",
    "PERIOD_MONTH",
    "PERIOD_TODAY",
    "PERIOD_WEEK",
    "PERIOD_YESTERDAY",
    "build_daily_report",
    "build_summary",
    "date_window",
    "mxn",
    "period_window",
    "render_csv",
    "send_afternoon_summary",
]


def mxn(cents: int) -> str:
    return f"${cents / 100:,.2f}"


@dataclass
class _Metrics:
    sales_total_cents: int = 0
    sales_count: int = 0
    cash_cents: int = 0
    codi_cents: int = 0
    card_cents: int = 0
    por_conciliar_cents: int = 0
    por_conciliar_count: int = 0
    expenses_cents: int = 0
    expenses_count: int = 0
    waste_units: int = 0
    waste_cents: int = 0
    shortage_cents: int = 0


async def _metrics(
    db: AsyncSession, business_id: uuid.UUID, start: datetime, end: datetime
) -> _Metrics:
    metrics = _Metrics()

    method_rows = (
        await db.execute(
            select(
                Sale.payment_method,
                func.count(Sale.id),
                func.coalesce(func.sum(Sale.total_cents), 0),
            )
            .where(
                Sale.business_id == business_id,
                Sale.status == "paid",
                Sale.created_at >= start,
                Sale.created_at < end,
            )
            .group_by(Sale.payment_method)
        )
    ).all()
    for method, count, total in method_rows:
        metrics.sales_count += int(count)
        metrics.sales_total_cents += int(total)
        if method == "cash":
            metrics.cash_cents = int(total)
        elif method == "codi":
            metrics.codi_cents = int(total)
        elif method == "card":
            metrics.card_cents = int(total)

    pending = (
        await db.execute(
            select(
                func.count(Sale.id),
                func.coalesce(func.sum(Sale.total_cents), 0),
            ).where(
                Sale.business_id == business_id,
                Sale.status == "por_conciliar",
                Sale.created_at >= start,
                Sale.created_at < end,
            )
        )
    ).one()
    metrics.por_conciliar_count = int(pending[0])
    metrics.por_conciliar_cents = int(pending[1])

    expense = (
        await db.execute(
            select(
                func.count(Expense.id),
                func.coalesce(func.sum(Expense.amount_cents), 0),
            ).where(
                Expense.business_id == business_id,
                Expense.created_at >= start,
                Expense.created_at < end,
            )
        )
    ).one()
    metrics.expenses_count = int(expense[0])
    metrics.expenses_cents = int(expense[1])

    waste = (
        await db.execute(
            select(
                func.coalesce(func.sum(-InventoryMovement.quantity_delta), 0),
                func.coalesce(
                    func.sum(
                        -InventoryMovement.quantity_delta * Product.price_cents
                    ),
                    0,
                ),
            )
            .join(
                Product, InventoryMovement.product_id == Product.id
            )
            .where(
                InventoryMovement.business_id == business_id,
                InventoryMovement.movement_type == "merma",
                InventoryMovement.created_at >= start,
                InventoryMovement.created_at < end,
            )
        )
    ).one()
    metrics.waste_units = int(waste[0])
    metrics.waste_cents = int(waste[1])

    shortage = await db.scalar(
        select(func.coalesce(func.sum(-CashCut.difference_cents), 0)).where(
            CashCut.business_id == business_id,
            CashCut.result == "faltante",
            CashCut.created_at >= start,
            CashCut.created_at < end,
        )
    )
    metrics.shortage_cents = int(shortage or 0)

    return metrics


def _pct_change(current: int, previous: int) -> float | None:
    if previous == 0:
        return None
    return round((current - previous) / previous * 100, 1)


async def _group_totals(
    db: AsyncSession, business_id: uuid.UUID, start: datetime, end: datetime
) -> tuple[list[GroupTotal], list[GroupTotal]]:
    stall_rows = (
        await db.execute(
            select(
                Sale.stall_id,
                func.count(Sale.id),
                func.coalesce(func.sum(Sale.total_cents), 0),
            )
            .where(
                Sale.business_id == business_id,
                Sale.status == "paid",
                Sale.created_at >= start,
                Sale.created_at < end,
            )
            .group_by(Sale.stall_id)
        )
    ).all()
    stall_names: dict[uuid.UUID, str] = {}
    if stall_rows:
        stalls = (
            await db.scalars(
                select(Stall).where(
                    Stall.business_id == business_id,
                    Stall.id.in_([row[0] for row in stall_rows]),
                )
            )
        ).all()
        stall_names = {stall.id: stall.name for stall in stalls}
    by_stall = [
        GroupTotal(
            key=str(stall_id),
            name=stall_names.get(stall_id, "Puesto"),
            total_cents=int(total),
            sales_count=int(count),
        )
        for stall_id, count, total in sorted(
            stall_rows, key=lambda row: int(row[2]), reverse=True
        )
    ]

    employee_rows = (
        await db.execute(
            select(
                Sale.employee_id,
                func.count(Sale.id),
                func.coalesce(func.sum(Sale.total_cents), 0),
            )
            .where(
                Sale.business_id == business_id,
                Sale.status == "paid",
                Sale.created_at >= start,
                Sale.created_at < end,
            )
            .group_by(Sale.employee_id)
        )
    ).all()
    employee_ids = [row[0] for row in employee_rows if row[0] is not None]
    employee_names: dict[uuid.UUID, str] = {}
    if employee_ids:
        employees = (
            await db.scalars(
                select(Employee).where(
                    Employee.business_id == business_id,
                    Employee.id.in_(employee_ids),
                )
            )
        ).all()
        employee_names = {
            employee.id: employee.full_name for employee in employees
        }
    by_employee = [
        GroupTotal(
            key=str(employee_id) if employee_id is not None else "owner",
            name=(
                employee_names.get(employee_id, "Empleado")
                if employee_id is not None
                else "Dueño"
            ),
            total_cents=int(total),
            sales_count=int(count),
        )
        for employee_id, count, total in sorted(
            employee_rows, key=lambda row: int(row[2]), reverse=True
        )
    ]
    return by_stall, by_employee


async def _top_products(
    db: AsyncSession, business_id: uuid.UUID, start: datetime, end: datetime
) -> list[ProductTotal]:
    rows = (
        await db.execute(
            select(
                SaleItem.product_id,
                SaleItem.product_name,
                func.sum(SaleItem.quantity),
                func.sum(SaleItem.line_total_cents),
            )
            .join(Sale, SaleItem.sale_id == Sale.id)
            .where(
                Sale.business_id == business_id,
                Sale.status == "paid",
                Sale.created_at >= start,
                Sale.created_at < end,
            )
            .group_by(SaleItem.product_id, SaleItem.product_name)
            .order_by(func.sum(SaleItem.line_total_cents).desc())
            .limit(5)
        )
    ).all()
    return [
        ProductTotal(
            product_id=str(product_id) if product_id is not None else None,
            name=name,
            units=int(units),
            total_cents=int(total),
        )
        for product_id, name, units, total in rows
    ]


async def _sold_out(
    db: AsyncSession, business_id: uuid.UUID
) -> list[SoldOutItem]:
    products = (
        await db.scalars(
            select(Product).where(Product.business_id == business_id)
        )
    ).all()
    stock_rows = (
        await db.scalars(
            select(StockLevel).where(StockLevel.business_id == business_id)
        )
    ).all()
    totals: dict[uuid.UUID, int] = {}
    for row in stock_rows:
        totals[row.product_id] = totals.get(row.product_id, 0) + row.quantity
    items = []
    for product in products:
        if product.archived_at is not None:
            continue
        if not product.is_available:
            items.append(
                SoldOutItem(product_id=str(product.id), name=product.name)
            )
        elif product.id in totals and totals[product.id] == 0:
            items.append(
                SoldOutItem(product_id=str(product.id), name=product.name)
            )
    return items


async def _summary_for_window(
    db: AsyncSession,
    business: Business,
    period: str,
    start: datetime,
    end: datetime,
) -> ReportSummaryOut:
    metrics = await _metrics(db, business.id, start, end)
    by_stall, by_employee = await _group_totals(db, business.id, start, end)
    top_products = await _top_products(db, business.id, start, end)
    sold_out = await _sold_out(db, business.id)
    utility_cents = (
        metrics.sales_total_cents - metrics.expenses_cents - metrics.waste_cents
    )

    return ReportSummaryOut(
        period=period,
        timezone=business.timezone or DEFAULT_TZ,
        start=ensure_aware_utc(start),
        end=ensure_aware_utc(end),
        sales=SalesBlock(
            total_cents=metrics.sales_total_cents,
            sales_count=metrics.sales_count,
            cash_cents=metrics.cash_cents,
            codi_cents=metrics.codi_cents,
            card_cents=metrics.card_cents,
            por_conciliar_cents=metrics.por_conciliar_cents,
            por_conciliar_count=metrics.por_conciliar_count,
        ),
        by_stall=by_stall,
        by_employee=by_employee,
        expenses=ExpensesBlock(
            total_cents=metrics.expenses_cents, count=metrics.expenses_count
        ),
        waste=WasteBlock(units=metrics.waste_units, total_cents=metrics.waste_cents),
        utility_cents=utility_cents,
        cash_shortage_cents=metrics.shortage_cents,
        top_products=top_products,
        sold_out=sold_out,
        previous=None,
    )


async def build_summary(
    db: AsyncSession,
    business: Business,
    period: str,
    compare: bool,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    now: datetime | None = None,
) -> ReportSummaryOut:
    if date_from is not None or date_to is not None:
        if date_from is None or date_to is None:
            raise ValueError("date_from y date_to deben enviarse juntos")
        start, end = custom_date_window(business.timezone, date_from, date_to)
        label = PERIOD_CUSTOM
        prev_start = prev_end = None
        if compare:
            span_days = (date_to - date_from).days + 1
            prev_to = date_from - timedelta(days=1)
            prev_from = prev_to - timedelta(days=span_days - 1)
            prev_start, prev_end = custom_date_window(
                business.timezone, prev_from, prev_to
            )
    else:
        start, end, prev_start, prev_end = period_window(
            business.timezone, period, now=now
        )
        label = period

    summary = await _summary_for_window(db, business, label, start, end)
    if compare and prev_start is not None and prev_end is not None:
        prev_metrics = await _metrics(db, business.id, prev_start, prev_end)
        summary.previous = PeriodComparison(
            period="previous",
            sales_total_cents=prev_metrics.sales_total_cents,
            sales_count=prev_metrics.sales_count,
            expenses_cents=prev_metrics.expenses_cents,
            waste_cents=prev_metrics.waste_cents,
            utility_cents=(
                prev_metrics.sales_total_cents
                - prev_metrics.expenses_cents
                - prev_metrics.waste_cents
            ),
            sales_change_pct=_pct_change(
                summary.sales.total_cents, prev_metrics.sales_total_cents
            ),
        )
    return summary


def _daily_body(day: date, summary: ReportSummaryOut) -> str:
    sales = summary.sales
    methods = f"efectivo {mxn(sales.cash_cents)}"
    if sales.codi_cents:
        methods += f", CoDi {mxn(sales.codi_cents)}"
    if sales.card_cents:
        methods += f", tarjeta {mxn(sales.card_cents)}"
    parts = [
        f"Ventas {mxn(sales.total_cents)} en {sales.sales_count} venta(s)"
        f" ({methods})",
        f"gastos {mxn(summary.expenses.total_cents)}",
        f"merma {summary.waste.units} pza(s) (~{mxn(summary.waste.total_cents)})",
        f"ventas netas {mxn(summary.utility_cents)}",
    ]
    if sales.por_conciliar_count:
        parts.append(
            f"por conciliar {sales.por_conciliar_count} venta(s)"
            f" ({mxn(sales.por_conciliar_cents)})"
        )
    if summary.cash_shortage_cents:
        parts.append(f"faltante de corte {mxn(summary.cash_shortage_cents)}")
    if summary.sold_out:
        names = ", ".join(item.name for item in summary.sold_out[:5])
        parts.append(f"agotados: {names}")
    return f"Reporte MESA {day.isoformat()}: " + ". ".join(parts) + "."


async def send_afternoon_summary(
    db: AsyncSession, business: Business, day: date
) -> list[Notification]:
    start, end = date_window(business.timezone, day)
    summary = await _summary_for_window(db, business, PERIOD_TODAY, start, end)
    return await notify(
        db,
        business_id=business.id,
        trigger="afternoon_summary",
        title=f"Resumen de la tarde {day.isoformat()}",
        body=_daily_body(day, summary),
        payload={
            "date": day.isoformat(),
            "sales_total_cents": summary.sales.total_cents,
            "utility_cents": summary.utility_cents,
        },
        dedupe_key=f"afternoon_summary:{business.id}:{day.isoformat()}",
        whatsapp=True,
    )


async def build_daily_report(
    db: AsyncSession, business: Business, day: date
) -> tuple[ReportSummaryOut, list[Notification]]:
    start, end = date_window(business.timezone, day)
    summary = await _summary_for_window(db, business, PERIOD_TODAY, start, end)
    rows = await notify(
        db,
        business_id=business.id,
        trigger="daily_report",
        title=f"Reporte del día {day.isoformat()}",
        body=_daily_body(day, summary),
        payload={
            "date": day.isoformat(),
            "sales_total_cents": summary.sales.total_cents,
            "sales_count": summary.sales.sales_count,
            "utility_cents": summary.utility_cents,
            "sold_out": [item.name for item in summary.sold_out],
        },
        dedupe_key=f"daily_report:{business.id}:{day.isoformat()}",
        whatsapp=True,
    )
    return summary, rows


_METHOD_LABELS = {
    "cash": "efectivo",
    "codi": "CoDi",
    "card": "tarjeta",
    "credit": "fiado",
}
_STATUS_LABELS = {
    "pending": "pendiente",
    "paid": "pagada",
    "por_conciliar": "por conciliar",
    "cancelled": "cancelada",
}


async def render_csv(
    db: AsyncSession, business: Business, period: str
) -> str:
    start, end, _, _ = period_window(business.timezone, period)
    summary = await build_summary(db, business, period, compare=True)

    sales = (
        await db.scalars(
            select(Sale)
            .where(
                Sale.business_id == business.id,
                Sale.created_at >= start,
                Sale.created_at < end,
            )
            .order_by(Sale.folio_number)
        )
    ).all()
    stall_names: dict[uuid.UUID, str] = {}
    employee_names: dict[uuid.UUID, str] = {}
    if sales:
        stalls = (
            await db.scalars(
                select(Stall).where(
                    Stall.business_id == business.id,
                    Stall.id.in_({sale.stall_id for sale in sales}),
                )
            )
        ).all()
        stall_names = {stall.id: stall.name for stall in stalls}
        employee_ids = {
            sale.employee_id for sale in sales if sale.employee_id is not None
        }
        if employee_ids:
            employees = (
                await db.scalars(
                    select(Employee).where(
                        Employee.business_id == business.id,
                        Employee.id.in_(employee_ids),
                    )
                )
            ).all()
            employee_names = {
                employee.id: employee.full_name for employee in employees
            }

    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\r\n")
    sales_block = summary.sales
    writer.writerow(["MESA", "Reporte", summary.period, summary.timezone])
    writer.writerow([])
    writer.writerow(["Resumen", "", ""])
    writer.writerow(["Ventas", sales_block.sales_count, mxn(sales_block.total_cents)])
    writer.writerow(["Efectivo", "", mxn(sales_block.cash_cents)])
    writer.writerow(["CoDi", "", mxn(sales_block.codi_cents)])
    writer.writerow(["Tarjeta", "", mxn(sales_block.card_cents)])
    writer.writerow(
        ["Por conciliar", sales_block.por_conciliar_count, mxn(sales_block.por_conciliar_cents)]
    )
    writer.writerow(["Gastos", summary.expenses.count, mxn(summary.expenses.total_cents)])
    writer.writerow(["Merma (pzas)", summary.waste.units, mxn(summary.waste.total_cents)])
    writer.writerow(["Ventas netas", "", mxn(summary.utility_cents)])
    if summary.previous is not None:
        writer.writerow(
            [
                "Ventas periodo anterior",
                summary.previous.sales_count,
                mxn(summary.previous.sales_total_cents),
            ]
        )
    writer.writerow([])
    writer.writerow(["Folio", "Puesto", "Empleado", "Método", "Estado", "Total"])
    for sale in sales:
        writer.writerow(
            [
                sale.folio,
                stall_names.get(sale.stall_id, ""),
                (
                    employee_names.get(sale.employee_id, "Dueño")
                    if sale.employee_id is not None
                    else "Dueño"
                ),
                _METHOD_LABELS.get(sale.payment_method, sale.payment_method),
                _STATUS_LABELS.get(sale.status, sale.status),
                mxn(sale.total_cents),
            ]
        )
    return buffer.getvalue()
