"""B10 — día civil del negocio (America/Mexico_City), no UTC del servidor."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest
from httpx import AsyncClient

from app.core.business_time import (
    PERIOD_TODAY,
    PERIOD_YESTERDAY,
    custom_date_window,
    local_day,
    period_window,
)
from tests.helpers import auth_headers, create_employee, login_employee, register_owner

MX = "America/Mexico_City"


def test_local_day_before_mexico_midnight_is_previous_utc_date() -> None:
    # 00:15 UTC = 18:15 del día anterior en México (UTC−6).
    frozen = datetime(2026, 12, 11, 0, 15, tzinfo=UTC)
    assert local_day(MX, now=frozen) == date(2026, 12, 10)
    assert local_day(MX, now=frozen) != frozen.date()


def test_day_boundary_exactly_at_local_midnight() -> None:
    just_before = datetime(2026, 12, 11, 5, 59, 59, tzinfo=UTC)  # 23:59:59 MX
    at_midnight = datetime(2026, 12, 11, 6, 0, 0, tzinfo=UTC)  # 00:00 MX
    assert local_day(MX, now=just_before) == date(2026, 12, 10)
    assert local_day(MX, now=at_midnight) == date(2026, 12, 11)


def test_period_today_at_0015_utc_uses_mexico_day() -> None:
    frozen = datetime(2026, 12, 11, 0, 15, tzinfo=UTC)
    start, end, prev_start, prev_end = period_window(MX, PERIOD_TODAY, now=frozen)
    assert start == datetime(2026, 12, 10, 6, 0, 0)
    assert end == datetime(2026, 12, 11, 6, 0, 0)
    assert prev_start == datetime(2026, 12, 9, 6, 0, 0)
    assert prev_end == start


def test_period_yesterday_window() -> None:
    frozen = datetime(2026, 12, 11, 0, 15, tzinfo=UTC)
    start, end, _, _ = period_window(MX, PERIOD_YESTERDAY, now=frozen)
    assert start == datetime(2026, 12, 9, 6, 0, 0)
    assert end == datetime(2026, 12, 10, 6, 0, 0)


def test_custom_date_window_inclusive_days() -> None:
    start, end = custom_date_window(MX, date(2026, 12, 9), date(2026, 12, 10))
    assert start == datetime(2026, 12, 9, 6, 0, 0)
    assert end == datetime(2026, 12, 11, 6, 0, 0)


@pytest.mark.asyncio
async def test_summary_today_returns_aware_mexico_bounds(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    frozen = datetime(2026, 12, 11, 0, 15, tzinfo=UTC)

    class _FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):  # type: ignore[no-untyped-def]
            if tz is None:
                return frozen.replace(tzinfo=None)
            return frozen.astimezone(tz)

    monkeypatch.setattr("app.core.business_time.datetime", _FrozenDateTime)

    owner = await register_owner(client, email="b10-summary@example.com")
    token = owner["access_token"]
    response = await client.get(
        "/api/v1/reports/summary?period=today",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["period"] == "today"
    assert body["timezone"] == MX
    assert body["start"].startswith("2026-12-10T06:00:00")
    assert body["start"].endswith("Z") or "+00:00" in body["start"]
    assert body["end"].startswith("2026-12-11T06:00:00")


@pytest.mark.asyncio
async def test_summary_yesterday_and_date_range(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    frozen = datetime(2026, 12, 11, 0, 15, tzinfo=UTC)

    class _FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):  # type: ignore[no-untyped-def]
            if tz is None:
                return frozen.replace(tzinfo=None)
            return frozen.astimezone(tz)

    monkeypatch.setattr("app.core.business_time.datetime", _FrozenDateTime)

    owner = await register_owner(client, email="b10-range@example.com")
    token = owner["access_token"]

    yesterday = await client.get(
        "/api/v1/reports/summary?period=yesterday",
        headers=auth_headers(token),
    )
    assert yesterday.status_code == 200, yesterday.text
    y = yesterday.json()
    assert y["period"] == "yesterday"
    assert y["start"].startswith("2026-12-09T06:00:00")
    assert y["end"].startswith("2026-12-10T06:00:00")

    custom = await client.get(
        "/api/v1/reports/summary?date_from=2026-12-08&date_to=2026-12-09",
        headers=auth_headers(token),
    )
    assert custom.status_code == 200, custom.text
    c = custom.json()
    assert c["period"] == "custom"
    assert c["start"].startswith("2026-12-08T06:00:00")
    assert c["end"].startswith("2026-12-10T06:00:00")

    today = date(2026, 12, 10)
    for days in (7, 30):
        date_from = today - timedelta(days=days - 1)
        ranged = await client.get(
            "/api/v1/reports/summary",
            params={"date_from": date_from.isoformat(), "date_to": today.isoformat()},
            headers=auth_headers(token),
        )
        assert ranged.status_code == 200, ranged.text
        summary = ranged.json()
        assert summary["period"] == "custom"
        assert summary["start"].startswith(f"{date_from.isoformat()}T06:00:00")
        assert summary["end"].startswith(
            f"{(today + timedelta(days=1)).isoformat()}T06:00:00"
        )


@pytest.mark.asyncio
async def test_check_in_defaults_to_business_local_day(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    frozen = datetime(2026, 12, 11, 0, 15, tzinfo=UTC)

    class _FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):  # type: ignore[no-untyped-def]
            if tz is None:
                return frozen.replace(tzinfo=None)
            return frozen.astimezone(tz)

    monkeypatch.setattr("app.core.business_time.datetime", _FrozenDateTime)

    owner = await register_owner(client, email="b10-checkin@example.com")
    owner_token = owner["access_token"]
    employee = await create_employee(
        client,
        owner_token,
        nickname="Confiado",
        is_trusted=True,
    )
    emp_login = await login_employee(client, employee["code"])
    emp_token = emp_login["access_token"]

    response = await client.post(
        "/api/v1/attendance/check-in",
        json={},
        headers=auth_headers(emp_token),
    )
    assert response.status_code == 200, response.text
    assert response.json()["work_date"] == "2026-12-10"


@pytest.mark.asyncio
async def test_respond_defaults_to_business_local_day(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    frozen = datetime(2026, 12, 11, 0, 15, tzinfo=UTC)

    class _FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):  # type: ignore[no-untyped-def]
            if tz is None:
                return frozen.replace(tzinfo=None)
            return frozen.astimezone(tz)

    monkeypatch.setattr("app.core.business_time.datetime", _FrozenDateTime)

    owner = await register_owner(client, email="b10-respond@example.com")
    owner_token = owner["access_token"]
    employee = await create_employee(client, owner_token, nickname="Tarde")
    emp_login = await login_employee(client, employee["code"])
    emp_token = emp_login["access_token"]

    response = await client.post(
        "/api/v1/attendance/respond",
        json={"response": "yes"},
        headers=auth_headers(emp_token),
    )
    assert response.status_code == 200, response.text
    assert response.json()["attendance"]["work_date"] == "2026-12-10"


@pytest.mark.asyncio
async def test_daily_report_defaults_to_mexico_day(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    frozen = datetime(2026, 12, 11, 0, 15, tzinfo=UTC)

    class _FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):  # type: ignore[no-untyped-def]
            if tz is None:
                return frozen.replace(tzinfo=None)
            return frozen.astimezone(tz)

    monkeypatch.setattr("app.core.business_time.datetime", _FrozenDateTime)

    owner = await register_owner(client, email="b10-daily@example.com")
    token = owner["access_token"]
    response = await client.post(
        "/api/v1/reports/daily",
        json={},
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["timezone"] == MX
    assert body["start"].startswith("2026-12-10T06:00:00")
    assert body["end"].startswith("2026-12-11T06:00:00")
