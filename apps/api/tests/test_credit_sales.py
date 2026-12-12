from __future__ import annotations

import uuid
from datetime import date, timedelta
from typing import Any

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


async def _scenario(
    client: AsyncClient, token: str
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    stall = await create_stall(client, token, name="Puesto Fiado Venta")
    product = await create_product(
        client,
        token,
        name="Papas",
        price_cents=4500,
    )
    await add_stock(client, token, stall["id"], product["id"], 20)
    session = await open_day_session(client, token, stall["id"], opening_cash_cents=10000)
    return stall, product, session


async def test_credit_sale_does_not_move_expected_cash_until_collected(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="credit-sale@example.com")
    token = owner["access_token"]
    stall, product, session = await _scenario(client, token)
    due = (date.today() + timedelta(days=3)).isoformat()

    preview_before = await client.get(
        f"/api/v1/cash-cuts/preview?day_session_id={session['id']}",
        headers=auth_headers(token),
    )
    assert preview_before.status_code == 200, preview_before.text
    expected_before = preview_before.json()["expected_cash_cents"]

    sale = await client.post(
        "/api/v1/sales",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product["id"], "quantity": 2}],
            "amount_received_cents": 0,
            "payment_method": "credit",
            "credit": {
                "customer_name": "Doña Lupita",
                "due_date": due,
                "customer_phone": "+52 55 1111 2222",
                "note": "2×Papas",
            },
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=auth_headers(token),
    )
    assert sale.status_code == 201, sale.text
    body = sale.json()
    assert body["payment_method"] == "credit"
    assert body["amount_received_cents"] == 0
    assert body["change_cents"] == 0
    assert body["total_cents"] == 9000

    credits = await client.get(
        "/api/v1/credits?status=pending",
        headers=auth_headers(token),
    )
    assert credits.status_code == 200
    assert len(credits.json()) == 1
    credit = credits.json()[0]
    assert credit["sale_id"] == body["id"]
    assert credit["customer_name"] == "Doña Lupita"
    assert credit["customer_phone"] == "+52 55 1111 2222"
    assert credit["amount_cents"] == 9000

    preview_after_sale = await client.get(
        f"/api/v1/cash-cuts/preview?day_session_id={session['id']}",
        headers=auth_headers(token),
    )
    assert preview_after_sale.status_code == 200
    assert preview_after_sale.json()["expected_cash_cents"] == expected_before

    pay_key = str(uuid.uuid4())
    paid = await client.post(
        f"/api/v1/credits/{credit['id']}/pay",
        json={"payment_method": "cash", "idempotency_key": pay_key},
        headers=auth_headers(token),
    )
    assert paid.status_code == 200, paid.text
    assert paid.json()["status"] == "paid"
    assert paid.json()["collected_payment_method"] == "cash"

    again = await client.post(
        f"/api/v1/credits/{credit['id']}/pay",
        json={"payment_method": "cash", "idempotency_key": pay_key},
        headers=auth_headers(token),
    )
    assert again.status_code == 200
    assert again.json()["id"] == credit["id"]

    preview_after_pay = await client.get(
        f"/api/v1/cash-cuts/preview?day_session_id={session['id']}",
        headers=auth_headers(token),
    )
    assert preview_after_pay.status_code == 200
    assert preview_after_pay.json()["expected_cash_cents"] == expected_before + 9000


async def test_employee_can_sell_on_credit_when_can_sell(client: AsyncClient) -> None:
    owner = await register_owner(client, email="credit-employee@example.com")
    token = owner["access_token"]
    stall, product, session = await _scenario(client, token)
    employee = await create_employee(
        client,
        token,
        default_stall_id=stall["id"],
        can_sell=True,
    )
    login = await login_employee(client, employee["code"])
    due = (date.today() + timedelta(days=2)).isoformat()

    sale = await client.post(
        "/api/v1/sales",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product["id"], "quantity": 1}],
            "amount_received_cents": 0,
            "payment_method": "credit",
            "credit": {"customer_name": "Cliente", "due_date": due},
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=auth_headers(login["access_token"]),
    )
    assert sale.status_code == 201, sale.text
    assert sale.json()["payment_method"] == "credit"


async def test_credit_sale_decrements_stock(client: AsyncClient) -> None:
    owner = await register_owner(client, email="credit-stock@example.com")
    token = owner["access_token"]
    stall, product, session = await _scenario(client, token)
    due = (date.today() + timedelta(days=1)).isoformat()

    before = await client.get(
        f"/api/v1/stock?stall_id={stall['id']}&product_id={product['id']}",
        headers=auth_headers(token),
    )
    assert before.status_code == 200, before.text
    qty_before = before.json()[0]["quantity"]
    assert qty_before == 20

    sale = await client.post(
        "/api/v1/sales",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product["id"], "quantity": 3}],
            "amount_received_cents": 0,
            "payment_method": "credit",
            "credit": {"customer_name": "Vecina", "due_date": due},
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=auth_headers(token),
    )
    assert sale.status_code == 201, sale.text
    assert sale.json()["payment_method"] == "credit"
    assert sale.json()["total_cents"] == 13500

    after = await client.get(
        f"/api/v1/stock?stall_id={stall['id']}&product_id={product['id']}",
        headers=auth_headers(token),
    )
    assert after.status_code == 200, after.text
    assert after.json()[0]["quantity"] == qty_before - 3

    credits = await client.get(
        "/api/v1/credits?status=pending",
        headers=auth_headers(token),
    )
    assert credits.status_code == 200
    assert any(row["sale_id"] == sale.json()["id"] for row in credits.json())

    preview = await client.get(
        f"/api/v1/cash-cuts/preview?day_session_id={session['id']}",
        headers=auth_headers(token),
    )
    assert preview.status_code == 200
    assert preview.json()["expected_cash_cents"] == 10000
