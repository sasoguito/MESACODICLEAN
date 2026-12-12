from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient

from tests.helpers import (
    add_stock,
    auth_headers,
    create_employee,
    create_product,
    create_stall,
    login_employee,
    open_day_session,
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
        {"product_id": products["Papas"]["id"], "quantity": 5},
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


async def _create_cut(
    client: AsyncClient,
    token: str,
    session_id: str,
    counted_cash_cents: int,
    reason: str | None = None,
) -> Any:
    payload: dict[str, Any] = {
        "day_session_id": session_id,
        "counted_cash_cents": counted_cash_cents,
    }
    if reason is not None:
        payload["reason"] = reason
    return await client.post(
        "/api/v1/cash-cuts",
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


async def test_cut_shortage_with_codi_sale_closes_session(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="cut-short@example.com")
    token = owner["access_token"]
    webhook_token, _ = await _configure_pey(client, token)
    stall, products, session = await _sales_scenario(client, token)

    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 201, response.text
    assert response.json()["total_cents"] == 31500

    confirmed_codi = await create_product(
        client, token, name="Prueba CoDi", price_cents=5, category="Otro"
    )
    pending_codi = await create_product(
        client, token, name="Pendiente CoDi", price_cents=1, category="Otro"
    )
    await add_stock(client, token, stall["id"], confirmed_codi["id"], 5)
    await add_stock(client, token, stall["id"], pending_codi["id"], 5)
    response = await client.post(
        "/api/v1/payments/codi-intents",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": confirmed_codi["id"], "quantity": 1}],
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
            intent, transaction_id="tx_cut_codi", amount=0.01
        ),
        webhook_id="wh_cut_codi",
    )
    assert webhook_response.status_code == 202, webhook_response.text
    assert webhook_response.json()["status"] == "processed"

    pending_response = await client.post(
        "/api/v1/payments/codi-intents",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": pending_codi["id"], "quantity": 1}],
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=auth_headers(token),
    )
    assert pending_response.status_code in (200, 201), pending_response.text
    assert pending_response.json()["sale"]["status"] == "pending"

    for customer, amount_cents in (("Fiado grande", 4000), ("Fiado pequeño", 1)):
        credit_response = await client.post(
            "/api/v1/credits",
            json={
                "customer_name": customer,
                "amount_cents": amount_cents,
                "due_date": "2026-12-19",
                "stall_id": stall["id"],
            },
            headers=auth_headers(token),
        )
        assert credit_response.status_code == 201, credit_response.text

    preview_response = await client.get(
        f"/api/v1/cash-cuts/preview?day_session_id={session['id']}",
        headers=auth_headers(token),
    )
    assert preview_response.status_code == 200, preview_response.text
    preview = preview_response.json()
    assert preview["expected_codi_cents"] == 5
    assert preview["por_conciliar_cents"] == 1
    assert preview["por_conciliar_count"] == 1
    assert {
        "expected_codi_cents",
        "por_conciliar_cents",
        "por_conciliar_count",
    }.issubset(preview)

    response = await _create_cut(
        client,
        token,
        session["id"],
        30000,
        reason="Se entregó cambio de más en una venta",
    )
    assert response.status_code == 201, response.text
    cut = response.json()
    assert cut["expected_cash_cents"] == 31500
    assert cut["expected_codi_cents"] == 5
    assert cut["expected_card_cents"] == 0
    assert cut["counted_cash_cents"] == 30000
    assert cut["difference_cents"] == -1500
    assert cut["result"] == "faltante"
    assert cut["reason"] == "Se entregó cambio de más en una venta"

    response = await client.get(
        f"/api/v1/day-sessions/current?stall_id={stall['id']}",
        headers=auth_headers(token),
    )
    assert response.status_code == 200
    assert response.json() == []

    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 409
    assert response.json()["detail"] == "SESION_CERRADA"

    inbox = await _owner_notifications(client, token)
    cash_cut_notes = [n for n in inbox if n["trigger"] == "cash_cut"]
    assert len(cash_cut_notes) == 1
    assert cash_cut_notes[0]["channel"] == "inbox"
    whatsapp = await _owner_notifications(client, token, channel="whatsapp")
    assert [n for n in whatsapp if n["trigger"] == "cash_cut"] == []


async def test_cut_exact_is_completo_without_reason(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="cut-exact@example.com")
    token = owner["access_token"]
    stall, products, session = await _sales_scenario(client, token)
    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 201, response.text

    response = await _create_cut(client, token, session["id"], 31500)
    assert response.status_code == 201, response.text
    cut = response.json()
    assert cut["result"] == "completo"
    assert cut["difference_cents"] == 0
    assert cut["reason"] is None


async def test_cut_overage_requires_reason(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="cut-over@example.com")
    token = owner["access_token"]
    stall, products, session = await _sales_scenario(client, token)
    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 201, response.text

    response = await _create_cut(client, token, session["id"], 32000)
    assert response.status_code == 422
    assert response.json()["detail"] == "MOTIVO_REQUERIDO"

    response = await _create_cut(
        client, token, session["id"], 32000, reason="Quedó un billete del fondo"
    )
    assert response.status_code == 201, response.text
    cut = response.json()
    assert cut["result"] == "sobrante"
    assert cut["difference_cents"] == 500


async def test_cut_expected_includes_expenses_and_returns(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="cut-math@example.com")
    token = owner["access_token"]
    stall, products, _ = await _sales_scenario(client, token)
    response = await client.get(
        f"/api/v1/day-sessions/current?stall_id={stall['id']}",
        headers=auth_headers(token),
    )
    assert response.status_code == 200
    first_session_id = response.json()[0]["id"]
    await client.post(
        f"/api/v1/day-sessions/{first_session_id}/close",
        headers=auth_headers(token),
    )
    session = await _reopen_session(client, token, stall, 50000)

    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 201, response.text
    sale = response.json()

    response = await client.post(
        "/api/v1/expenses",
        json={
            "stall_id": stall["id"],
            "amount_cents": 10000,
            "concept": "Compra de bolsas",
            "payment_source": "cash",
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 201, response.text

    papas_item = next(
        item for item in sale["items"] if item["product_name"] == "Papas"
    )
    response = await client.post(
        f"/api/v1/sales/{sale['id']}/returns",
        json={
            "sale_item_id": papas_item["id"],
            "quantity": 1,
            "reason": "Producto defectuoso",
            "restock": False,
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 201, response.text

    # 50000 fondo + 31500 ventas - 10000 gasto - 4500 devolución = 67000
    response = await _create_cut(client, token, session["id"], 67000)
    assert response.status_code == 201, response.text
    cut = response.json()
    assert cut["expected_cash_cents"] == 67000
    assert cut["result"] == "completo"


async def _reopen_session(
    client: AsyncClient,
    token: str,
    stall: dict[str, Any],
    opening_cash_cents: int,
) -> dict[str, Any]:
    response = await client.post(
        "/api/v1/day-sessions",
        json={
            "stall_id": stall["id"],
            "opening_cash_cents": opening_cash_cents,
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 201, response.text
    return response.json()


async def test_cut_conflicts_and_closed_session(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="cut-conflict@example.com")
    token = owner["access_token"]
    stall, products, session = await _sales_scenario(client, token)
    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 201, response.text

    response = await _create_cut(client, token, session["id"], 31500)
    assert response.status_code == 201, response.text

    response = await _create_cut(
        client, token, session["id"], 31500, reason="Reintento"
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "CORTE_YA_EXISTE"

    other = await _sales_scenario_in_stall(client, token)
    other_session = other["session"]
    response = await client.post(
        f"/api/v1/day-sessions/{other_session['id']}/close",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    response = await _create_cut(
        client, token, other_session["id"], 0, reason="Cierre sin ventas"
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "SESION_CERRADA"


async def _sales_scenario_in_stall(
    client: AsyncClient, token: str
) -> dict[str, Any]:
    stall = await create_stall(client, token, name="Puesto Norte")
    session = await open_day_session(client, token, stall["id"])
    return {"stall": stall, "session": session}


async def test_cut_owner_only_and_cross_business_404(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="cut-owner@example.com")
    token = owner["access_token"]
    _stall, _products, session = await _sales_scenario(client, token)

    employee = await create_employee(client, token)
    employee_login = await login_employee(client, employee["code"])
    response = await _create_cut(
        client, employee_login["access_token"], session["id"], 0
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "SOLO_DUENO"

    other_owner = await register_owner(client, email="cut-other@example.com")
    response = await _create_cut(
        client, other_owner["access_token"], session["id"], 0
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "SESION_NO_ENCONTRADA"

    response = await client.get(
        "/api/v1/cash-cuts", headers=auth_headers(other_owner["access_token"])
    )
    assert response.status_code == 200
    assert response.json() == []


async def test_normal_sale_creates_no_notification(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="cut-silent@example.com")
    token = owner["access_token"]
    stall, products, session = await _sales_scenario(client, token)
    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 201, response.text

    inbox = await _owner_notifications(client, token)
    whatsapp = await _owner_notifications(client, token, channel="whatsapp")
    assert inbox == []
    assert whatsapp == []


async def test_cut_history_lists_results(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="cut-history@example.com")
    token = owner["access_token"]
    stall, products, session = await _sales_scenario(client, token)
    response = await _cash_sale(client, token, stall, session, products)
    assert response.status_code == 201, response.text
    response = await _create_cut(
        client,
        token,
        session["id"],
        30000,
        reason="Faltó un billete de 500",
    )
    assert response.status_code == 201, response.text

    response = await client.get(
        "/api/v1/cash-cuts", headers=auth_headers(token)
    )
    assert response.status_code == 200, response.text
    cuts = response.json()
    assert len(cuts) == 1
    assert cuts[0]["result"] == "faltante"
    assert cuts[0]["difference_cents"] == -1500

    response = await client.get(
        f"/api/v1/cash-cuts?stall_id={stall['id']}",
        headers=auth_headers(token),
    )
    assert response.status_code == 200
    assert len(response.json()) == 1
