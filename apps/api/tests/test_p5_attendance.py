from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.services.notifications import (
    WHATSAPP_TRIGGERS,
    NotificationTriggerError,
    notify,
)
from tests.helpers import (
    auth_headers,
    create_employee,
    login_employee,
    register_owner,
)

WORK_DATE = "2030-01-02"


async def _employee_token(
    client: AsyncClient, owner_token: str, *, nickname: str = "Juan"
) -> tuple[dict[str, Any], str]:
    employee = await create_employee(
        client,
        owner_token,
        nickname=nickname,
        full_name=f"{nickname} Pérez",
    )
    login = await login_employee(client, employee["code"])
    return employee, login["access_token"]


async def _respond(
    client: AsyncClient,
    token: str,
    response: str,
    work_date: str = WORK_DATE,
) -> Any:
    return await client.post(
        "/api/v1/attendance/respond",
        json={"work_date": work_date, "response": response},
        headers=auth_headers(token),
    )


async def _notifications(
    client: AsyncClient, token: str, *, channel: str | None = None
) -> list[dict[str, Any]]:
    url = "/api/v1/notifications"
    if channel is not None:
        url = f"{url}?channel={channel}"
    response = await client.get(url, headers=auth_headers(token))
    assert response.status_code == 200, response.text
    return response.json()["items"]


async def test_no_go_notifies_whatsapp_and_opens_coverage(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="att-no@example.com")
    owner_token = owner["access_token"]
    employee, token = await _employee_token(client, owner_token)

    response = await _respond(client, token, "no")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["attendance"]["status"] == "absent"
    assert body["coverage_url"].startswith("https://wa.me/")
    assert body["coverage_payload"]["employee_id"] == employee["id"]
    assert body["coverage_payload"]["work_date"] == WORK_DATE

    whatsapp = await _notifications(client, owner_token, channel="whatsapp")
    assert len(whatsapp) == 1
    assert whatsapp[0]["trigger"] == "employee_no_go"
    assert employee["nickname"] in whatsapp[0]["body"]

    inbox = await _notifications(client, owner_token, channel="inbox")
    assert len(inbox) == 1
    assert inbox[0]["trigger"] == "employee_no_go"

    # Re-respond "no": dedupe must not duplicate the WhatsApp notice.
    response = await _respond(client, token, "no")
    assert response.status_code == 200, response.text
    whatsapp = await _notifications(client, owner_token, channel="whatsapp")
    assert len(whatsapp) == 1


async def test_yes_and_late_are_inbox_only(client: AsyncClient) -> None:
    owner = await register_owner(client, email="att-yes@example.com")
    owner_token = owner["access_token"]
    _, token = await _employee_token(client, owner_token)

    response = await _respond(client, token, "yes")
    assert response.status_code == 200, response.text
    assert response.json()["attendance"]["status"] == "present"
    assert response.json()["coverage_url"] is None

    response = await _respond(client, token, "late", work_date="2030-01-03")
    assert response.status_code == 200, response.text
    assert response.json()["attendance"]["status"] == "late"

    whatsapp = await _notifications(client, owner_token, channel="whatsapp")
    assert whatsapp == []
    inbox = await _notifications(client, owner_token, channel="inbox")
    triggers = {n["trigger"] for n in inbox}
    assert triggers == {"attendance"}


async def test_check_in_is_idempotent_and_inbox_only(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="att-checkin@example.com")
    owner_token = owner["access_token"]
    _, token = await _employee_token(client, owner_token)

    response = await client.post(
        "/api/v1/attendance/check-in",
        json={"work_date": WORK_DATE},
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    first = response.json()
    assert first["status"] == "present"
    assert first["checked_in_at"] is not None

    response = await client.post(
        "/api/v1/attendance/check-in",
        json={"work_date": WORK_DATE},
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    second = response.json()
    first_ts = datetime.fromisoformat(first["checked_in_at"].replace("Z", "+00:00"))
    second_ts = datetime.fromisoformat(
        second["checked_in_at"].replace("Z", "+00:00")
    )
    if second_ts.tzinfo is None:
        second_ts = second_ts.replace(tzinfo=UTC)
    assert first_ts == second_ts

    whatsapp = await _notifications(client, owner_token, channel="whatsapp")
    assert whatsapp == []
    checkins = [
        n
        for n in await _notifications(client, owner_token, channel="inbox")
        if n["trigger"] == "checkin"
    ]
    assert len(checkins) == 1


async def test_owner_covers_absence(client: AsyncClient) -> None:
    owner = await register_owner(client, email="att-cover@example.com")
    owner_token = owner["access_token"]
    employee, token = await _employee_token(client, owner_token)
    coverer, _ = await _employee_token(client, owner_token, nickname="Pedro")

    await _respond(client, token, "yes")
    attendance_id = (await _respond(client, token, "no")).json()["attendance"][
        "id"
    ]

    response = await client.post(
        f"/api/v1/attendance/{attendance_id}/cover",
        json={"covered_by_employee_id": coverer["id"]},
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 200, response.text
    covered = response.json()
    assert covered["status"] == "covered"
    assert covered["covered_by_employee_id"] == coverer["id"]

    # A covered record is no longer absent: covering again must fail.
    response = await client.post(
        f"/api/v1/attendance/{attendance_id}/cover",
        json={"covered_by_employee_id": employee["id"]},
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "COBERTURA_NO_APLICA"


async def test_cover_requires_absent_and_same_business(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="att-cover2@example.com")
    owner_token = owner["access_token"]
    _, token = await _employee_token(client, owner_token)
    coverer, _ = await _employee_token(client, owner_token, nickname="Pedro")

    attendance_id = (await _respond(client, token, "yes")).json()["attendance"][
        "id"
    ]
    response = await client.post(
        f"/api/v1/attendance/{attendance_id}/cover",
        json={"covered_by_employee_id": coverer["id"]},
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "COBERTURA_NO_APLICA"

    other_owner = await register_owner(client, email="att-cover3@example.com")
    _, other_employee_token = await _employee_token(
        client, other_owner["access_token"], nickname="Luis"
    )
    attendance_id = (await _respond(client, other_employee_token, "no")).json()[
        "attendance"
    ]["id"]
    response = await client.post(
        f"/api/v1/attendance/{attendance_id}/cover",
        json={"covered_by_employee_id": coverer["id"]},
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "ASISTENCIA_NO_ENCONTRADA"


async def test_respond_and_check_in_are_employee_only(client: AsyncClient) -> None:
    owner = await register_owner(client, email="att-owner@example.com")
    owner_token = owner["access_token"]

    response = await _respond(client, owner_token, "no")
    assert response.status_code == 403
    assert response.json()["detail"] == "SOLO_EMPLEADO"

    response = await client.post(
        "/api/v1/attendance/check-in",
        json={"work_date": WORK_DATE},
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "SOLO_EMPLEADO"


async def test_list_scopes_employee_to_own_records(client: AsyncClient) -> None:
    owner = await register_owner(client, email="att-list@example.com")
    owner_token = owner["access_token"]
    _, juan_token = await _employee_token(client, owner_token, nickname="Juan")
    _, pedro_token = await _employee_token(client, owner_token, nickname="Pedro")

    await _respond(client, juan_token, "yes")
    await _respond(client, pedro_token, "late")

    response = await client.get(
        "/api/v1/attendance",
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 200
    assert len(response.json()["items"]) == 2

    response = await client.get(
        "/api/v1/attendance", headers=auth_headers(juan_token)
    )
    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) == 1
    assert items[0]["status"] == "present"

    response = await client.get(
        f"/api/v1/attendance?work_date={WORK_DATE}",
        headers=auth_headers(juan_token),
    )
    assert response.status_code == 200
    assert len(response.json()["items"]) == 1


async def test_mark_notification_read(client: AsyncClient) -> None:
    owner = await register_owner(client, email="att-read@example.com")
    owner_token = owner["access_token"]
    _, token = await _employee_token(client, owner_token)
    await _respond(client, token, "no")

    inbox_rows = await _notifications(client, owner_token, channel="inbox")
    response = await client.post(
        f"/api/v1/notifications/{inbox_rows[0]['id']}/read",
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 200, response.text
    assert response.json()["read_at"] is not None
    assert response.json()["status"] == "read"

    all_rows = await _notifications(client, owner_token, channel="inbox")
    assert all(n["read_at"] is not None for n in all_rows)

    other_owner = await register_owner(client, email="att-read2@example.com")
    response = await client.post(
        f"/api/v1/notifications/{inbox_rows[0]['id']}/read",
        headers=auth_headers(other_owner["access_token"]),
    )
    assert response.status_code == 404


async def test_notify_whatsapp_only_for_whitelisted_triggers(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    owner = await register_owner(client, email="att-notify@example.com")
    response = await client.get(
        "/api/v1/auth/me", headers=auth_headers(owner["access_token"])
    )
    assert response.status_code == 200, response.text
    business_id = uuid.UUID(response.json()["business"]["id"])

    async with session_factory() as db:
        rows = await notify(
            db,
            business_id=business_id,
            trigger="cash_cut",
            title="Corte",
            body="Corte de prueba",
            dedupe_key="test:cash_cut:1",
            whatsapp=True,
        )
        assert [row.channel for row in rows] == ["inbox"]

        with pytest.raises(NotificationTriggerError):
            await notify(
                db,
                business_id=business_id,
                trigger="venta",
                title="Venta",
                body="No permitido",
                dedupe_key="test:venta:1",
                whatsapp=True,
            )
        await db.rollback()

    assert WHATSAPP_TRIGGERS == {
        "daily_report",
        "codi_reconciled",
        "codi_not_received",
        "employee_no_go",
        "product_sold_out",
        "stock_low",
        "attendance_untrusted",
        "afternoon_summary",
    }
