"""Límites de día / periodo en la zona horaria del negocio."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

DEFAULT_TZ = "America/Mexico_City"

PERIOD_TODAY = "today"
PERIOD_YESTERDAY = "yesterday"
PERIOD_WEEK = "week"
PERIOD_MONTH = "month"
PERIOD_CUSTOM = "custom"
PERIODS = (PERIOD_TODAY, PERIOD_YESTERDAY, PERIOD_WEEK, PERIOD_MONTH)


def zoneinfo(tz_name: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(tz_name or DEFAULT_TZ)
    except Exception:
        return ZoneInfo(DEFAULT_TZ)


def ensure_aware_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def to_naive_utc(value: datetime) -> datetime:
    return ensure_aware_utc(value).replace(tzinfo=None)


def now_in_tz(tz_name: str | None, *, now: datetime | None = None) -> datetime:
    tz = zoneinfo(tz_name)
    if now is None:
        return datetime.now(tz)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    return now.astimezone(tz)


def local_day(tz_name: str | None, *, now: datetime | None = None) -> date:
    return now_in_tz(tz_name, now=now).date()


def date_window(
    tz_name: str | None, day: date
) -> tuple[datetime, datetime]:
    """Ventana [start, end) del día civil en la zona del negocio, en UTC naive."""
    tz = zoneinfo(tz_name)
    start_local = datetime(day.year, day.month, day.day, tzinfo=tz)
    end_local = start_local + timedelta(days=1)
    return to_naive_utc(start_local), to_naive_utc(end_local)


def custom_date_window(
    tz_name: str | None, date_from: date, date_to: date
) -> tuple[datetime, datetime]:
    if date_to < date_from:
        raise ValueError("date_to anterior a date_from")
    start, _ = date_window(tz_name, date_from)
    _, end = date_window(tz_name, date_to)
    return start, end


def period_window(
    tz_name: str | None,
    period: str,
    *,
    now: datetime | None = None,
) -> tuple[datetime, datetime, datetime, datetime]:
    """
    Devuelve (start, end, prev_start, prev_end) en UTC naive, half-open [start, end).
    Calculado con el día civil de la zona del negocio.
    """
    now_local = now_in_tz(tz_name, now=now)
    if period == PERIOD_TODAY:
        start_local = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
        end_local = start_local + timedelta(days=1)
        prev_start_local = start_local - timedelta(days=1)
        prev_end_local = start_local
    elif period == PERIOD_YESTERDAY:
        end_local = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
        start_local = end_local - timedelta(days=1)
        prev_end_local = start_local
        prev_start_local = start_local - timedelta(days=1)
    elif period == PERIOD_WEEK:
        start_local = (
            now_local - timedelta(days=now_local.weekday())
        ).replace(hour=0, minute=0, second=0, microsecond=0)
        end_local = start_local + timedelta(days=7)
        prev_start_local = start_local - timedelta(days=7)
        prev_end_local = start_local
    elif period == PERIOD_MONTH:
        start_local = now_local.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        if start_local.month == 12:
            next_month = start_local.replace(year=start_local.year + 1, month=1)
        else:
            next_month = start_local.replace(month=start_local.month + 1)
        if start_local.month == 1:
            prev_start_local = start_local.replace(year=start_local.year - 1, month=12)
        else:
            prev_start_local = start_local.replace(month=start_local.month - 1)
        end_local = next_month
        prev_end_local = start_local
    else:
        raise ValueError(f"Periodo inválido: {period}")
    return (
        to_naive_utc(start_local),
        to_naive_utc(end_local),
        to_naive_utc(prev_start_local),
        to_naive_utc(prev_end_local),
    )
