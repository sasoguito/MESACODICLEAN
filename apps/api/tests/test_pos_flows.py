"""Cobertura de flujos POS: modo solo/colaborativo, empleado, producto, venta y fiado."""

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
    owner_payload,
    register_owner,
    seed_demo,
)

# Minimal 1x1 PNG as data URI for product/owner photo tests.
_TINY_PNG_DATA_URI = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


async def _stock_quantity(
    client: AsyncClient,
    token: str,
    stall_id: str,
    product_id: str,
) -> int:
    response = await client.get(
        f"/api/v1/stock?stall_id={stall_id}&product_id={product_id}",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    rows = response.json()
    assert len(rows) == 1
    return int(rows[0]["quantity"])


def _sale_payload(
    stall: dict[str, Any],
    session: dict[str, Any],
    items: list[tuple[dict[str, Any], int]],
    amount_received_cents: int,
) -> dict[str, Any]:
    return {
        "stall_id": stall["id"],
        "day_session_id": session["id"],
        "items": [
            {"product_id": product["id"], "quantity": quantity}
            for product, quantity in items
        ],
        "amount_received_cents": amount_received_cents,
        "idempotency_key": str(uuid.uuid4()),
        "offline": False,
    }


async def _solo_sale_ready(
    client: AsyncClient,
    *,
    email: str,
    stock_units: int = 10,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any], dict[str, Any]]:
    owner = await register_owner(client, email=email, mode="solo")
    demo = await seed_demo(client, owner["access_token"])
    stall = demo["stall"]
    products = {product["name"]: product for product in demo["products"]}
    papas = products["Papas"]
    await add_stock(
        client,
        owner["access_token"],
        stall["id"],
        papas["id"],
        stock_units,
    )
    session = await open_day_session(
        client,
        owner["access_token"],
        stall["id"],
        opening_cash_cents=10000,
    )
    return owner, stall, papas, session


async def test_owner_mode_solo_can_create_sale(client: AsyncClient) -> None:
    owner, stall, papas, session = await _solo_sale_ready(
        client,
        email="pos-solo-sale@example.com",
    )
    response = await client.post(
        "/api/v1/sales",
        json=_sale_payload(stall, session, [(papas, 1)], 5000),
        headers=auth_headers(owner["access_token"]),
    )
    assert response.status_code in {200, 201}, response.text
    sale = response.json()
    assert sale["status"] == "paid"
    assert sale["total_cents"] == 4500
    assert sale["change_cents"] == 500


async def test_owner_mode_colaborativo_cannot_create_sale(client: AsyncClient) -> None:
    owner = await register_owner(
        client,
        email="pos-colab-owner@example.com",
        mode="colaborativo",
    )
    assert owner["business"]["mode"] == "colaborativo"
    demo = await seed_demo(client, owner["access_token"])
    stall = demo["stall"]
    papas = next(p for p in demo["products"] if p["name"] == "Papas")
    await add_stock(client, owner["access_token"], stall["id"], papas["id"], 5)
    session = await open_day_session(client, owner["access_token"], stall["id"])

    response = await client.post(
        "/api/v1/sales",
        json=_sale_payload(stall, session, [(papas, 1)], 4500),
        headers=auth_headers(owner["access_token"]),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "ERROR_DUENO_NO_VENDE"


async def test_employee_login_and_create_sale_ok(client: AsyncClient) -> None:
    owner, stall, papas, session = await _solo_sale_ready(
        client,
        email="pos-employee-sale@example.com",
    )
    employee = await create_employee(
        client,
        owner["access_token"],
        default_stall_id=stall["id"],
        can_sell=True,
    )
    login = await login_employee(client, employee["code"])
    response = await client.post(
        "/api/v1/sales",
        json=_sale_payload(stall, session, [(papas, 1)], 4500),
        headers=auth_headers(login["access_token"]),
    )
    assert response.status_code == 201, response.text
    assert response.json()["employee_id"] == employee["id"]
    assert response.json()["status"] == "paid"


async def test_create_product_without_photo_appears_in_list(client: AsyncClient) -> None:
    owner = await register_owner(client, email="pos-product-no-photo@example.com")
    headers = auth_headers(owner["access_token"])
    product = await create_product(
        client,
        owner["access_token"],
        name="Tacos",
        price_cents=2500,
        photo_url=None,
    )
    assert product["photo_url"] is None

    listed = await client.get("/api/v1/products", headers=headers)
    assert listed.status_code == 200
    by_id = {item["id"]: item for item in listed.json()}
    assert product["id"] in by_id
    assert by_id[product["id"]]["photo_url"] is None
    assert by_id[product["id"]]["name"] == "Tacos"


async def test_create_product_with_photo_data_uri_appears_in_list(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="pos-product-photo@example.com")
    headers = auth_headers(owner["access_token"])
    product = await create_product(
        client,
        owner["access_token"],
        name="Agua",
        price_cents=1500,
        category="Bebida",
        photo_url=_TINY_PNG_DATA_URI,
    )
    assert product["photo_url"] == _TINY_PNG_DATA_URI

    listed = await client.get("/api/v1/products", headers=headers)
    assert listed.status_code == 200
    by_id = {item["id"]: item for item in listed.json()}
    assert product["id"] in by_id
    assert by_id[product["id"]]["photo_url"] == _TINY_PNG_DATA_URI


async def test_cash_sale_change_and_stock_decreases(client: AsyncClient) -> None:
    owner, stall, papas, session = await _solo_sale_ready(
        client,
        email="pos-cash-change@example.com",
        stock_units=10,
    )
    token = owner["access_token"]
    before = await _stock_quantity(client, token, stall["id"], papas["id"])
    assert before == 10

    # 2×Papas ($45) = $90; efectivo $200 → cambio $110; stock 10→8; corte cuadra
    response = await client.post(
        "/api/v1/sales",
        json=_sale_payload(stall, session, [(papas, 2)], 20000),
        headers=auth_headers(token),
    )
    assert response.status_code == 201, response.text
    sale = response.json()
    assert sale["payment_method"] == "cash"
    assert sale["total_cents"] == 9000
    assert sale["amount_received_cents"] == 20000
    assert sale["change_cents"] == 11000
    assert await _stock_quantity(client, token, stall["id"], papas["id"]) == 8

    cut = await client.post(
        "/api/v1/cash-cuts",
        json={
            "day_session_id": session["id"],
            "counted_cash_cents": session["opening_cash_cents"] + 9000,
        },
        headers=auth_headers(token),
    )
    assert cut.status_code == 201, cut.text
    body = cut.json()
    assert body["expected_cash_cents"] == session["opening_cash_cents"] + 9000
    assert body["difference_cents"] == 0
    assert body["result"] == "completo"


async def test_create_credit_fiado_and_mark_paid(client: AsyncClient) -> None:
    owner = await register_owner(client, email="pos-fiado@example.com")
    token = owner["access_token"]
    stall = await create_stall(client, token, name="Puesto Fiado POS")
    due = (date.today() + timedelta(days=5)).isoformat()

    created = await client.post(
        "/api/v1/credits",
        json={
            "customer_name": "Doña Rosa",
            "amount_cents": 8000,
            "due_date": due,
            "stall_id": stall["id"],
            "note": "1×Papas fiado",
        },
        headers=auth_headers(token),
    )
    assert created.status_code == 201, created.text
    credit = created.json()
    assert credit["status"] == "pending"
    assert credit["customer_name"] == "Doña Rosa"

    pending = await client.get(
        "/api/v1/credits?status=pending",
        headers=auth_headers(token),
    )
    assert pending.status_code == 200
    assert any(row["id"] == credit["id"] for row in pending.json())

    paid = await client.post(
        f"/api/v1/credits/{credit['id']}/pay",
        headers=auth_headers(token),
    )
    assert paid.status_code == 200, paid.text
    assert paid.json()["status"] == "paid"
    assert paid.json()["paid_at"] is not None

    pending_after = await client.get(
        "/api/v1/credits?status=pending",
        headers=auth_headers(token),
    )
    assert pending_after.status_code == 200
    assert not any(row["id"] == credit["id"] for row in pending_after.json())


async def test_create_employee_code_starts_with_mesa(client: AsyncClient) -> None:
    owner = await register_owner(client, email="pos-employee-code@example.com")
    employee = await create_employee(
        client,
        owner["access_token"],
        nickname="Luis",
        full_name="Luis Gómez",
    )
    assert employee["code"].startswith("MESA-")
    assert "MESA-LUIS-" in employee["code"] or employee["code"].startswith("MESA-")
    assert len(employee["code"].rsplit("-", 1)[-1]) == 4


async def test_register_owner_solo_without_photo_business_exists(
    client: AsyncClient,
) -> None:
    response = await client.post(
        "/api/v1/auth/register-owner",
        json=owner_payload(
            email="pos-register-solo@example.com",
            mode="solo",
            photo_url=None,
        ),
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["business"]["id"]
    assert body["business"]["mode"] == "solo"
    assert body["business"]["photo_url"] is None
    assert body["business"]["name"] == "Papas El Güero"

    me = await client.get(
        "/api/v1/businesses/me",
        headers=auth_headers(body["access_token"]),
    )
    assert me.status_code == 200
    assert me.json()["id"] == body["business"]["id"]
    assert me.json()["mode"] == "solo"
    assert me.json()["photo_url"] is None


async def test_register_owner_colaborativo_sets_mode(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/register-owner",
        json=owner_payload(
            email="pos-register-colab@example.com",
            mode="colaborativo",
            business_name="Taquería Colaborativa",
        ),
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["business"]["mode"] == "colaborativo"
    assert body["business"]["name"] == "Taquería Colaborativa"

    me = await client.get(
        "/api/v1/auth/me",
        headers=auth_headers(body["access_token"]),
    )
    assert me.status_code == 200
    assert me.json()["business"]["mode"] == "colaborativo"
