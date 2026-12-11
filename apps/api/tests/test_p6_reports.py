from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.payment_intent import PaymentIntent
from tests.helpers import (
    add_stock,
    auth_headers,
    create_employee,
    create_product,
    login_employee,
    register_owner,
)
from tests.test_payments import (
    _codi_payment_payload,
    _configure_pey,
    _sales_scenario,
    _send_webhook,
    fake_pey,  # noqa: F401  (registers the fixture for pytestmark)
)

pytestmark = pytest.mark.usefixtures("fake_pey")


def _cart(products: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        {"product_id": products["Papas"]["id"], "quantity": 2},
        {"product_id": products["Plátanos"]["id"], "quantity": 3},
        {"product_id": products["Chicharrones"]["id"], "quantity": 3},
    ]


async def _cash_sale(
    client: AsyncClient,
    token: str,
    stall: dict[str, Any],
    session: dict[str, Any],
    products: dict[str, Any],
    *,
    received: int = 50000,
    key: str | None = None,
) -> Any:
    payload = {
        "stall_id": stall["id"],
        "day_session_id": session["id"],
        "items": _cart(products),
        "amount_received_cents": received,
        "idempotency_key": key or str(uuid.uuid4()),
    }
    return await client.post(
        "/api/v1/sales",
        json=payload,
        headers=auth_headers(token),
    )


async def _owner_notifications(
    client: AsyncClient, token: str, *, channel: str | None = None
) -> list[dict[str, Any]]:
    url = "/api/v1/notifications"
    if channel is not None:
        url = f"{url}?channel={channel}"
    response = await client.get(url, headers=auth_headers(token))
    assert response.status_code == 200, response.text
    return response.json()["items"]


async def _count_notifications(
    client: AsyncClient,
    token: str,
    trigger: str,
    *,
    channel: str = "inbox",
) -> list[dict[str, Any]]:
    items = await _owner_notifications(client, token, channel=channel)
    return [item for item in items if item["trigger"] == trigger]


async def _pay_codi_sale(
    client: AsyncClient,
    token: str,
    webhook_token: str,
    stall: dict[str, Any],
    session: dict[str, Any],
    product_id: str,
) -> dict[str, Any]:
    response = await client.post(
        "/api/v1/payments/codi-intents",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product_id, "quantity": 1}],
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=auth_headers(token),
    )
    assert response.status_code in (200, 201), response.text
    intent = response.json()["intent"]
    webhook_response = await _send_webhook(
        client,
        webhook_token,
        _codi_payment_payload(
            intent, transaction_id=f"tx_{uuid.uuid4().hex[:12]}", amount=0.01
        ),
        webhook_id=f"wh_{uuid.uuid4().hex[:12]}",
    )
    assert webhook_response.status_code == 202, webhook_response.text
    assert webhook_response.json()["status"] == "processed"
    return intent


async def _run_requested_flow(
    client: AsyncClient, token: str
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    webhook_token, _ = await _configure_pey(client, token)
    stall, products, session = await _sales_scenario(client, token)

    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 201, response.text
    assert response.json()["total_cents"] == 31500

    cheap = await create_product(
        client, token, name="Prueba CoDi", price_cents=1, category="Otro"
    )
    await add_stock(client, token, stall["id"], cheap["id"], 5)
    await _pay_codi_sale(
        client, token, webhook_token, stall, session, cheap["id"]
    )

    response = await client.post(
        "/api/v1/expenses",
        json={
            "stall_id": stall["id"],
            "amount_cents": 2500,
            "concept": "Bolsas y servilletas",
            "payment_source": "cash",
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 201, response.text

    response = await client.post(
        "/api/v1/inventory/waste",
        json={
            "stall_id": stall["id"],
            "product_id": products["Papas"]["id"],
            "quantity": 3,
            "reason": "roto",
        },
        headers=auth_headers(token),
    )
    assert response.status_code in (200, 201), response.text
    return stall, products, session


async def test_summary_today_matches_requested_flow(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="reports-flow@example.com")
    token = owner["access_token"]
    stall, _products, _session = await _run_requested_flow(client, token)

    response = await client.get(
        "/api/v1/reports/summary?period=today&compare=true",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    summary = response.json()

    assert summary["period"] == "today"
    assert summary["timezone"] == "America/Mexico_City"
    assert summary["sales"]["total_cents"] == 31501
    assert summary["sales"]["sales_count"] == 2
    assert summary["sales"]["cash_cents"] == 31500
    assert summary["sales"]["codi_cents"] == 1
    assert summary["sales"]["card_cents"] == 0
    assert summary["sales"]["por_conciliar_cents"] == 0
    assert summary["sales"]["por_conciliar_count"] == 0

    assert summary["expenses"]["total_cents"] == 2500
    assert summary["expenses"]["count"] == 1
    assert summary["waste"]["units"] == 3
    assert summary["waste"]["total_cents"] == 13500
    assert summary["utility_cents"] == 15501
    assert summary["cash_shortage_cents"] == 0

    assert len(summary["by_stall"]) == 1
    assert summary["by_stall"][0]["name"] == stall["name"]
    assert summary["by_stall"][0]["total_cents"] == 31501
    assert len(summary["by_employee"]) == 1
    assert summary["by_employee"][0]["name"] == "Dueño"
    assert summary["by_employee"][0]["total_cents"] == 31501

    top_names = [item["name"] for item in summary["top_products"]]
    assert top_names[0] == "Plátanos"
    assert summary["top_products"][0]["units"] == 3
    assert summary["top_products"][0]["total_cents"] == 13500
    assert summary["sold_out"] == []

    assert summary["previous"] is not None
    assert summary["previous"]["sales_total_cents"] == 0
    assert summary["previous"]["sales_change_pct"] is None


async def test_export_csv_uses_mxn_format(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="reports-csv@example.com")
    token = owner["access_token"]
    stall, products, session = await _sales_scenario(client, token)
    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 201, response.text

    response = await client.get(
        "/api/v1/reports/export.csv?period=today",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    assert "text/csv" in response.headers["content-type"]
    assert "attachment" in response.headers["content-disposition"]
    body = response.text
    assert "$315.00" in body
    assert "$3,150.00" not in body
    assert "V-000001" in body
    assert "Efectivo" in body
    assert "Utilidad" in body
    assert "$25.00" not in body
    assert stall["name"] in body


async def test_daily_report_created_once_per_day(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="reports-daily@example.com")
    token = owner["access_token"]
    await _run_requested_flow(client, token)

    response = await client.post(
        "/api/v1/reports/daily",
        json={},
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    summary = response.json()
    assert summary["sales"]["total_cents"] == 31501
    assert summary["utility_cents"] == 15501

    whatsapp = await _count_notifications(
        client, token, "daily_report", channel="whatsapp"
    )
    inbox = await _count_notifications(client, token, "daily_report")
    assert len(whatsapp) == 1
    assert len(inbox) == 1
    assert "$315.01" in whatsapp[0]["body"]
    assert "utilidad $155.01" in whatsapp[0]["body"]
    assert "merma 3 pza(s)" in whatsapp[0]["body"]

    response = await client.post(
        "/api/v1/reports/daily",
        json={},
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    whatsapp = await _count_notifications(
        client, token, "daily_report", channel="whatsapp"
    )
    inbox = await _count_notifications(client, token, "daily_report")
    assert len(whatsapp) == 1
    assert len(inbox) == 1


async def _expire_intent(
    session_factory: async_sessionmaker[AsyncSession], intent_id: str
) -> None:
    async with session_factory() as session:
        intent = await session.get(PaymentIntent, uuid.UUID(intent_id))
        assert intent is not None
        intent.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        await session.commit()


async def _create_codi_intent(
    client: AsyncClient,
    token: str,
    stall: dict[str, Any],
    session: dict[str, Any],
    product_id: str,
) -> dict[str, Any]:
    response = await client.post(
        "/api/v1/payments/codi-intents",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product_id, "quantity": 1}],
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=auth_headers(token),
    )
    assert response.status_code in (200, 201), response.text
    return response.json()["intent"]


async def _force_verify(
    client: AsyncClient, token: str, intent_id: str
) -> Any:
    return await client.post(
        f"/api/v1/payments/intents/{intent_id}/verify",
        headers=auth_headers(token),
    )


async def test_codi_not_received_notifies_once(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    owner = await register_owner(client, email="reports-notrec@example.com")
    token = owner["access_token"]
    await _configure_pey(client, token)
    stall, _products, session = await _sales_scenario(client, token)
    cheap = await create_product(
        client, token, name="Barato", price_cents=1, category="Otro"
    )
    await add_stock(client, token, stall["id"], cheap["id"], 5)
    intent = await _create_codi_intent(
        client, token, stall, session, cheap["id"]
    )

    await _expire_intent(session_factory, intent["id"])
    response = await _force_verify(client, token, intent["id"])
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "expired"

    whatsapp = await _count_notifications(
        client, token, "codi_not_received", channel="whatsapp"
    )
    inbox = await _count_notifications(client, token, "codi_not_received")
    assert len(whatsapp) == 1
    assert len(inbox) == 1
    assert "$0.01" in whatsapp[0]["body"]
    assert "Por conciliar" in whatsapp[0]["body"]

    response = await _force_verify(client, token, intent["id"])
    assert response.status_code == 200, response.text
    whatsapp = await _count_notifications(
        client, token, "codi_not_received", channel="whatsapp"
    )
    assert len(whatsapp) == 1


async def test_codi_reconciled_after_late_webhook(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    owner = await register_owner(client, email="reports-reconciled@example.com")
    token = owner["access_token"]
    webhook_token, _ = await _configure_pey(client, token)
    stall, _products, session = await _sales_scenario(client, token)
    cheap = await create_product(
        client, token, name="Barato", price_cents=1, category="Otro"
    )
    await add_stock(client, token, stall["id"], cheap["id"], 5)
    intent = await _create_codi_intent(
        client, token, stall, session, cheap["id"]
    )

    await _expire_intent(session_factory, intent["id"])
    response = await _force_verify(client, token, intent["id"])
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "expired"

    payload = _codi_payment_payload(
        intent, transaction_id="tx_late_reconcile", amount=0.01
    )
    response = await _send_webhook(
        client, webhook_token, payload, webhook_id="wh_late_reconcile"
    )
    assert response.status_code == 202, response.text
    assert response.json()["status"] == "processed"

    whatsapp = await _count_notifications(
        client, token, "codi_reconciled", channel="whatsapp"
    )
    inbox = await _count_notifications(client, token, "codi_reconciled")
    assert len(whatsapp) == 1
    assert len(inbox) == 1
    assert "Se concilió pago CoDi de $0.01" in whatsapp[0]["body"]
    assert "Folio" in whatsapp[0]["body"]

    response = await _send_webhook(
        client, webhook_token, payload, webhook_id="wh_late_reconcile_dup"
    )
    assert response.status_code == 202, response.text
    assert response.json()["status"] == "duplicate"
    whatsapp = await _count_notifications(
        client, token, "codi_reconciled", channel="whatsapp"
    )
    assert len(whatsapp) == 1

    response = await client.get(
        "/api/v1/reports/summary?period=today",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    summary = response.json()
    assert summary["sales"]["codi_cents"] == 1
    assert summary["sales"]["sales_count"] == 1
    assert summary["sales"]["por_conciliar_count"] == 0


async def test_product_sold_out_notifies_once_per_day(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="reports-soldout@example.com")
    token = owner["access_token"]
    stall, _products, _session = await _sales_scenario(client, token)
    agotable = await create_product(
        client, token, name="Agotable", price_cents=100, category="Otro"
    )
    await add_stock(client, token, stall["id"], agotable["id"], 2)

    response = await client.post(
        "/api/v1/inventory/waste",
        json={
            "stall_id": stall["id"],
            "product_id": agotable["id"],
            "quantity": 2,
            "reason": "vencido",
        },
        headers=auth_headers(token),
    )
    assert response.status_code in (200, 201), response.text

    whatsapp = await _count_notifications(
        client, token, "product_sold_out", channel="whatsapp"
    )
    inbox = await _count_notifications(client, token, "product_sold_out")
    assert len(whatsapp) == 1
    assert len(inbox) == 1
    assert whatsapp[0]["title"] == "Se acabaron Agotable"

    await add_stock(client, token, stall["id"], agotable["id"], 1)
    response = await client.post(
        "/api/v1/inventory/waste",
        json={
            "stall_id": stall["id"],
            "product_id": agotable["id"],
            "quantity": 1,
            "reason": "vencido",
        },
        headers=auth_headers(token),
    )
    assert response.status_code in (200, 201), response.text

    whatsapp = await _count_notifications(
        client, token, "product_sold_out", channel="whatsapp"
    )
    inbox = await _count_notifications(client, token, "product_sold_out")
    assert len(whatsapp) == 1
    assert len(inbox) == 1

    response = await client.get(
        "/api/v1/reports/summary?period=today",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    sold_out = response.json()["sold_out"]
    assert any(item["name"] == "Agotable" for item in sold_out)


async def test_reports_owner_only_and_tenant_isolation(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="reports-owner@example.com")
    token = owner["access_token"]
    employee = await create_employee(client, token)
    employee_login = await login_employee(client, employee["code"])
    employee_token = employee_login["access_token"]

    response = await client.get(
        "/api/v1/reports/summary",
        headers=auth_headers(employee_token),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "SOLO_DUENO"

    response = await client.get(
        "/api/v1/reports/export.csv",
        headers=auth_headers(employee_token),
    )
    assert response.status_code == 403

    response = await client.post(
        "/api/v1/reports/daily",
        json={},
        headers=auth_headers(employee_token),
    )
    assert response.status_code == 403

    stall, products, session = await _sales_scenario(client, token)
    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 201, response.text

    other = await register_owner(client, email="reports-other@example.com")
    other_token = other["access_token"]
    response = await client.get(
        "/api/v1/reports/summary?period=today",
        headers=auth_headers(other_token),
    )
    assert response.status_code == 200, response.text
    summary = response.json()
    assert summary["sales"]["total_cents"] == 0
    assert summary["expenses"]["total_cents"] == 0
    assert summary["sold_out"] == []
