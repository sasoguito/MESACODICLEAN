from datetime import date, datetime

from pydantic import BaseModel


class GroupTotal(BaseModel):
    key: str
    name: str
    total_cents: int
    sales_count: int


class ProductTotal(BaseModel):
    product_id: str | None
    name: str
    units: int
    total_cents: int


class SoldOutItem(BaseModel):
    product_id: str
    name: str


class SalesBlock(BaseModel):
    total_cents: int
    sales_count: int
    cash_cents: int
    codi_cents: int
    card_cents: int
    por_conciliar_cents: int
    por_conciliar_count: int


class ExpensesBlock(BaseModel):
    total_cents: int
    count: int


class WasteBlock(BaseModel):
    units: int
    total_cents: int


class PeriodComparison(BaseModel):
    period: str
    sales_total_cents: int
    sales_count: int
    expenses_cents: int
    waste_cents: int
    utility_cents: int
    sales_change_pct: float | None


class ReportSummaryOut(BaseModel):
    period: str
    timezone: str
    start: datetime
    end: datetime
    sales: SalesBlock
    by_stall: list[GroupTotal]
    by_employee: list[GroupTotal]
    expenses: ExpensesBlock
    waste: WasteBlock
    utility_cents: int
    cash_shortage_cents: int
    top_products: list[ProductTotal]
    sold_out: list[SoldOutItem]
    previous: PeriodComparison | None


class DailyReportRequest(BaseModel):
    report_date: date | None = None
