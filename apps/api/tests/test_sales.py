from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from httpx import AsyncClient

from tests.helpers import (
    add_stock,
    auth_headers,
    create_employee,
    create_stall,
    login_employee,
    open_day_session,
    register_owner,
    seed_demo,
)


async def _scenario(
    client: AsyncClient,
    email: str,
    *,
    stock_units: int = 10,
) -> tuple[
    dict[str, Any],
    dict[str, Any],
    dict[str, dict[str, Any]],
    dict[str, Any],
]:
    owner = await register_owner(client, email=email)
    demo = await seed_demo(client, owner["access_token"])
    stall = demo["stall"]
    products = {product["name"]: product for product in demo["products"]}
    for product in products.values():
        await add_stock(
            client,
            owner["access_token"],
            stall["id"],
            product["id"],
            stock_units,
        )
    session = await open_day_session(
        client,
        owner["access_token"],
        stall["id"],
        opening_cash_cents=20000,
    )
    return owner, stall, products, session


def _sale_payload(
    stall: dict[str, Any],
    session: dict[str, Any],
    items: list[tuple[dict[str, Any], int]],
    amount_received_cents: int,
    *,
    key: str | None = None,
    offline: bool = False,
    client_created_at: str | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "stall_id": stall["id"],
        "day_session_id": session["id"],
        "items": [
            {"product_id": product["id"], "quantity": quantity}
            for product, quantity in items
        ],
        "amount_received_cents": amount_received_cents,
        "idempotency_key": key or str(uuid.uuid4()),
        "offline": offline,
    }
    if client_created_at is not None:
        payload["client_created_at"] = client_created_at
    return payload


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


async def test_day_session_open_current_and_close(client: AsyncClient) -> None:
    owner = await register_owner(client, email="session@example.com")
    demo = await seed_demo(client, owner["access_token"])
    stall = demo["stall"]
    token = owner["access_token"]

    session = await open_day_session(
        client,
        token,
        stall["id"],
        opening_cash_cents=50000,
    )
    assert session["status"] == "open"
    assert session["opening_cash_cents"] == 50000
    assert session["closed_at"] is None

    duplicate = await client.post(
        "/api/v1/day-sessions",
        json={"stall_id": stall["id"], "opening_cash_cents": 1000},
        headers=auth_headers(token),
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "SESION_YA_ABIERTA"

    current = await client.get(
        f"/api/v1/day-sessions/current?stall_id={stall['id']}",
        headers=auth_headers(token),
    )
    assert current.status_code == 200
    assert [row["id"] for row in current.json()] == [session["id"]]

    closed = await client.post(
        f"/api/v1/day-sessions/{session['id']}/close",
        headers=auth_headers(token),
    )
    assert closed.status_code == 200, closed.text
    assert closed.json()["status"] == "closed"
    assert closed.json()["closed_at"] is not None

    again = await client.post(
        f"/api/v1/day-sessions/{session['id']}/close",
        headers=auth_headers(token),
    )
    assert again.status_code == 409
    assert again.json()["detail"] == "SESION_CERRADA"

    after = await client.get(
        f"/api/v1/day-sessions/current?stall_id={stall['id']}",
        headers=auth_headers(token),
    )
    assert after.status_code == 200
    assert after.json() == []


async def test_cash_sale_315_change_185_folio_and_idempotency(
    client: AsyncClient,
) -> None:
    owner, stall, products, session = await _scenario(
        client,
        "sale-manual@example.com",
    )
    token = owner["access_token"]
    headers = auth_headers(token)
    key = str(uuid.uuid4())
    payload = _sale_payload(
        stall,
        session,
        [
            (products["Papas"], 2),
            (products["Plátanos"], 3),
            (products["Chicharrones"], 3),
        ],
        50000,
        key=key,
    )

    response = await client.post("/api/v1/sales", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    sale = response.json()
    assert sale["folio"] == "V-000001"
    assert sale["status"] == "paid"
    assert sale["payment_method"] == "cash"
    assert sale["subtotal_cents"] == 31500
    assert sale["total_cents"] == 31500
    assert sale["amount_received_cents"] == 50000
    assert sale["change_cents"] == 18500
    assert sale["is_offline"] is False
    assert sale["employee_id"] is None

    quantities = {item["product_name"]: item["quantity"] for item in sale["items"]}
    assert quantities == {
        "Papas": 2,
        "Plátanos": 3,
        "Chicharrones": 3,
    }
    for item in sale["items"]:
        assert item["line_total_cents"] == (
            item["unit_price_cents"] * item["quantity"]
        )
        assert item["returned_quantity"] == 0

    assert await _stock_quantity(client, token, stall["id"], products["Papas"]["id"]) == 8
    assert (
        await _stock_quantity(client, token, stall["id"], products["Plátanos"]["id"])
        == 7
    )
    assert (
        await _stock_quantity(
            client,
            token,
            stall["id"],
            products["Chicharrones"]["id"],
        )
        == 7
    )

    movements = await client.get(
        "/api/v1/inventory/movements?movement_type=venta",
        headers=headers,
    )
    assert movements.status_code == 200
    sales_movements = movements.json()
    assert len(sales_movements) == 3
    assert {movement["sale_id"] for movement in sales_movements} == {sale["id"]}
    assert all(movement["quantity_delta"] < 0 for movement in sales_movements)

    replay = await client.post("/api/v1/sales", json=payload, headers=headers)
    assert replay.status_code == 200, replay.text
    assert replay.json()["id"] == sale["id"]
    assert replay.json()["folio"] == "V-000001"
    assert (
        await _stock_quantity(client, token, stall["id"], products["Papas"]["id"])
        == 8
    )

    conflict_payload = {**payload, "amount_received_cents": 50001}
    conflict = await client.post(
        "/api/v1/sales",
        json=conflict_payload,
        headers=headers,
    )
    assert conflict.status_code == 409
    assert conflict.json()["detail"] == "IDEMPOTENCIA_CONFLICTO"

    second = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall,
            session,
            [(products["Papas"], 1)],
            4500,
        ),
        headers=headers,
    )
    assert second.status_code == 201, second.text
    assert second.json()["folio"] == "V-000002"
    assert second.json()["change_cents"] == 0

    listed = await client.get(
        f"/api/v1/sales?stall_id={stall['id']}",
        headers=headers,
    )
    assert listed.status_code == 200
    assert [row["id"] for row in listed.json()] == [
        second.json()["id"],
        sale["id"],
    ]

    by_session = await client.get(
        f"/api/v1/sales?day_session_id={session['id']}",
        headers=headers,
    )
    assert by_session.status_code == 200
    assert len(by_session.json()) == 2

    limited = await client.get(
        f"/api/v1/sales?stall_id={stall['id']}&limit=1",
        headers=headers,
    )
    assert [row["id"] for row in limited.json()] == [second.json()["id"]]

    paged = await client.get(
        f"/api/v1/sales?stall_id={stall['id']}&limit=1&offset=1",
        headers=headers,
    )
    assert [row["id"] for row in paged.json()] == [sale["id"]]

    now = datetime.now(UTC)
    recent = await client.get(
        "/api/v1/sales",
        params={
            "date_from": (now - timedelta(days=1)).isoformat(),
            "date_to": (now + timedelta(days=1)).isoformat(),
        },
        headers=headers,
    )
    assert recent.status_code == 200
    assert len(recent.json()) == 2

    future_only = await client.get(
        "/api/v1/sales",
        params={"date_from": (now + timedelta(days=1)).isoformat()},
        headers=headers,
    )
    assert future_only.status_code == 200
    assert future_only.json() == []

    invalid_range = await client.get(
        "/api/v1/sales",
        params={
            "date_from": (now + timedelta(days=1)).isoformat(),
            "date_to": (now - timedelta(days=1)).isoformat(),
        },
        headers=headers,
    )
    assert invalid_range.status_code == 422
    assert invalid_range.json()["detail"] == "RANGO_FECHAS_INVALIDO"

    detail = await client.get(f"/api/v1/sales/{sale['id']}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["id"] == sale["id"]


async def test_sale_insufficient_stock_does_not_change_any_level(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="sale-stock@example.com")
    demo = await seed_demo(client, owner["access_token"])
    stall = demo["stall"]
    products = {product["name"]: product for product in demo["products"]}
    token = owner["access_token"]

    await add_stock(client, token, stall["id"], products["Papas"]["id"], 5)
    await add_stock(client, token, stall["id"], products["Plátanos"]["id"], 1)
    await add_stock(
        client,
        token,
        stall["id"],
        products["Chicharrones"]["id"],
        5,
    )
    session = await open_day_session(client, token, stall["id"])

    response = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall,
            session,
            [
                (products["Papas"], 2),
                (products["Plátanos"], 2),
                (products["Chicharrones"], 2),
            ],
            24000,
        ),
        headers=auth_headers(token),
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "STOCK_INSUFICIENTE"

    assert await _stock_quantity(client, token, stall["id"], products["Papas"]["id"]) == 5
    assert (
        await _stock_quantity(client, token, stall["id"], products["Plátanos"]["id"])
        == 1
    )
    assert (
        await _stock_quantity(
            client,
            token,
            stall["id"],
            products["Chicharrones"]["id"],
        )
        == 5
    )

    sales = await client.get("/api/v1/sales", headers=auth_headers(token))
    assert sales.json() == []
    movements = await client.get(
        "/api/v1/inventory/movements?movement_type=venta",
        headers=auth_headers(token),
    )
    assert movements.json() == []


async def test_sale_requires_cash_and_session_or_uses_valid_offline_window(
    client: AsyncClient,
) -> None:
    owner, stall, products, session = await _scenario(
        client,
        "sale-session@example.com",
    )
    token = owner["access_token"]
    headers = auth_headers(token)
    papas = products["Papas"]

    insufficient = await client.post(
        "/api/v1/sales",
        json=_sale_payload(stall, session, [(papas, 1)], 4499),
        headers=headers,
    )
    assert insufficient.status_code == 422
    assert insufficient.json()["detail"] == "PAGO_INSUFICIENTE"
    assert await _stock_quantity(client, token, stall["id"], papas["id"]) == 10

    missing_time = await client.post(
        "/api/v1/sales",
        json=_sale_payload(stall, session, [(papas, 1)], 4500, offline=True),
        headers=headers,
    )
    assert missing_time.status_code == 422
    assert missing_time.json()["detail"] == "CLIENT_CREATED_AT_REQUERIDO"

    closed = await client.post(
        f"/api/v1/day-sessions/{session['id']}/close",
        headers=headers,
    )
    assert closed.status_code == 200, closed.text

    online = await client.post(
        "/api/v1/sales",
        json=_sale_payload(stall, session, [(papas, 1)], 4500),
        headers=headers,
    )
    assert online.status_code == 409
    assert online.json()["detail"] == "SESION_CERRADA"

    future_offline = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall,
            session,
            [(papas, 1)],
            4500,
            offline=True,
            client_created_at=(datetime.now(UTC) + timedelta(days=1)).isoformat(),
        ),
        headers=headers,
    )
    assert future_offline.status_code == 409
    assert future_offline.json()["detail"] == "FUERA_DE_SESION"

    offline = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall,
            session,
            [(papas, 1)],
            4500,
            offline=True,
            client_created_at="2020-01-01T10:00:00Z",
        ),
        headers=headers,
    )
    assert offline.status_code == 201, offline.text
    assert offline.json()["is_offline"] is True
    assert offline.json()["folio"] == "V-000001"
    assert await _stock_quantity(client, token, stall["id"], papas["id"]) == 9


async def test_offline_batch_creates_valid_sales_and_reports_each_error(
    client: AsyncClient,
) -> None:
    owner, stall, products, session = await _scenario(
        client,
        "sale-batch@example.com",
    )
    token = owner["access_token"]
    headers = auth_headers(token)
    closed = await client.post(
        f"/api/v1/day-sessions/{session['id']}/close",
        headers=headers,
    )
    assert closed.status_code == 200, closed.text

    before_close = "2020-01-01T10:00:00Z"
    valid_one = _sale_payload(
        stall,
        session,
        [(products["Papas"], 1)],
        4500,
        offline=True,
        client_created_at=before_close,
    )
    invalid = _sale_payload(
        stall,
        session,
        [(products["Papas"], 1)],
        4500,
        offline=True,
        client_created_at=before_close,
    )
    invalid["items"] = [{"product_id": str(uuid.uuid4()), "quantity": 1}]
    valid_two = _sale_payload(
        stall,
        session,
        [(products["Plátanos"], 2)],
        9000,
        offline=True,
        client_created_at=before_close,
    )

    batch = await client.post(
        "/api/v1/sales/sync",
        json={"sales": [valid_one, invalid, valid_two]},
        headers=headers,
    )
    assert batch.status_code == 200, batch.text
    results = batch.json()["results"]
    assert [result["status"] for result in results] == [
        "created",
        "error",
        "created",
    ]
    assert results[1]["detail"] == "PRODUCTO_NO_ENCONTRADO"
    assert results[0]["sale"]["is_offline"] is True
    assert results[2]["sale"]["is_offline"] is True

    assert await _stock_quantity(client, token, stall["id"], products["Papas"]["id"]) == 9
    assert (
        await _stock_quantity(client, token, stall["id"], products["Plátanos"]["id"])
        == 8
    )
    assert (
        await _stock_quantity(
            client,
            token,
            stall["id"],
            products["Chicharrones"]["id"],
        )
        == 10
    )

    listed = await client.get("/api/v1/sales", headers=headers)
    assert len(listed.json()) == 2
    created_ids = [result["sale"]["id"] for result in results if result["sale"]]

    replay = await client.post(
        "/api/v1/sales/sync",
        json={"sales": [valid_one, invalid, valid_two]},
        headers=headers,
    )
    assert replay.status_code == 200
    replay_results = replay.json()["results"]
    assert [result["status"] for result in replay_results] == [
        "duplicate",
        "error",
        "duplicate",
    ]
    assert [result["sale"]["id"] for result in replay_results if result["sale"]] == (
        created_ids
    )
    listed_after = await client.get("/api/v1/sales", headers=headers)
    assert len(listed_after.json()) == 2

    late = _sale_payload(
        stall,
        session,
        [(products["Chicharrones"], 1)],
        3000,
        offline=True,
        client_created_at=(datetime.now(UTC) + timedelta(days=1)).isoformat(),
    )
    late_batch = await client.post(
        "/api/v1/sales/sync",
        json={"sales": [late]},
        headers=headers,
    )
    assert late_batch.status_code == 200
    late_result = late_batch.json()["results"][0]
    assert late_result["status"] == "error"
    assert late_result["detail"] == "FUERA_DE_SESION"
    assert (
        await _stock_quantity(
            client,
            token,
            stall["id"],
            products["Chicharrones"]["id"],
        )
        == 10
    )


async def test_sale_return_restores_stock_limits_quantity_and_links_sale(
    client: AsyncClient,
) -> None:
    owner, stall, products, session = await _scenario(
        client,
        "sale-return@example.com",
    )
    token = owner["access_token"]
    headers = auth_headers(token)
    papas = products["Papas"]

    sale_response = await client.post(
        "/api/v1/sales",
        json=_sale_payload(stall, session, [(papas, 3)], 13500),
        headers=headers,
    )
    assert sale_response.status_code == 201, sale_response.text
    sale = sale_response.json()
    item = sale["items"][0]
    assert await _stock_quantity(client, token, stall["id"], papas["id"]) == 7

    reason = "Producto roto, el cliente lo devolvió dañado"
    returned = await client.post(
        f"/api/v1/sales/{sale['id']}/returns",
        json={
            "sale_item_id": item["id"],
            "quantity": 2,
            "reason": reason,
            "restock": True,
        },
        headers=headers,
    )
    assert returned.status_code == 201, returned.text
    sale_return = returned.json()
    assert sale_return["sale_id"] == sale["id"]
    assert sale_return["sale_item_id"] == item["id"]
    assert sale_return["quantity"] == 2
    assert sale_return["refund_cents"] == 9000
    assert sale_return["restocked"] is True
    assert await _stock_quantity(client, token, stall["id"], papas["id"]) == 9

    detail = await client.get(f"/api/v1/sales/{sale['id']}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["items"][0]["returned_quantity"] == 2
    assert detail.json()["total_cents"] == 13500

    movement_response = await client.get(
        f"/api/v1/inventory/movements?movement_type=devolucion"
        f"&product_id={papas['id']}",
        headers=headers,
    )
    assert movement_response.status_code == 200
    movements = movement_response.json()
    assert len(movements) == 1
    assert movements[0]["sale_id"] == sale["id"]
    assert movements[0]["quantity_delta"] == 2
    assert movements[0]["reason"] == reason

    over_return = await client.post(
        f"/api/v1/sales/{sale['id']}/returns",
        json={
            "sale_item_id": item["id"],
            "quantity": 2,
            "reason": "Otra devolución",
            "restock": True,
        },
        headers=headers,
    )
    assert over_return.status_code == 409
    assert over_return.json()["detail"] == "CANTIDAD_DEVOLUCION_EXCEDE"

    no_restock = await client.post(
        f"/api/v1/sales/{sale['id']}/returns",
        json={
            "sale_item_id": item["id"],
            "quantity": 1,
            "reason": "Se desechó",
            "restock": False,
        },
        headers=headers,
    )
    assert no_restock.status_code == 201, no_restock.text
    assert no_restock.json()["restocked"] is False
    assert no_restock.json()["refund_cents"] == 4500
    assert await _stock_quantity(client, token, stall["id"], papas["id"]) == 9

    detail_after = await client.get(f"/api/v1/sales/{sale['id']}", headers=headers)
    assert detail_after.json()["items"][0]["returned_quantity"] == 3

    second_sale = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall,
            session,
            [(products["Plátanos"], 1)],
            4500,
        ),
        headers=headers,
    )
    assert second_sale.status_code == 201, second_sale.text
    second_item = second_sale.json()["items"][0]
    second_id = second_sale.json()["id"]

    closed = await client.post(
        f"/api/v1/day-sessions/{session['id']}/close",
        headers=headers,
    )
    assert closed.status_code == 200, closed.text

    after_close = await client.post(
        f"/api/v1/sales/{second_id}/returns",
        json={
            "sale_item_id": second_item["id"],
            "quantity": 1,
            "reason": "Tarde",
            "restock": True,
        },
        headers=headers,
    )
    assert after_close.status_code == 409
    assert after_close.json()["detail"] == "SIN_SESION_ABIERTA"
    second_detail = await client.get(f"/api/v1/sales/{second_id}", headers=headers)
    assert second_detail.json()["items"][0]["returned_quantity"] == 0


async def test_employee_sales_are_limited_to_own_stall_and_permission(
    client: AsyncClient,
) -> None:
    owner, stall_a, products, session_a = await _scenario(
        client,
        "sale-employee@example.com",
    )
    owner_token = owner["access_token"]
    owner_headers = auth_headers(owner_token)

    stall_b = await create_stall(client, owner_token, name="Puesto Norte")
    for product in products.values():
        await add_stock(
            client,
            owner_token,
            stall_b["id"],
            product["id"],
            5,
        )
    session_b = await open_day_session(client, owner_token, stall_b["id"])

    owner_sale = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall_b,
            session_b,
            [(products["Papas"], 1)],
            4500,
        ),
        headers=owner_headers,
    )
    assert owner_sale.status_code == 201, owner_sale.text

    employee = await create_employee(
        client,
        owner_token,
        default_stall_id=stall_a["id"],
        can_sell=True,
    )
    employee_login = await login_employee(client, employee["code"])
    employee_headers = auth_headers(employee_login["access_token"])

    employee_sale = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall_a,
            session_a,
            [(products["Papas"], 1)],
            4500,
        ),
        headers=employee_headers,
    )
    assert employee_sale.status_code == 201, employee_sale.text
    assert employee_sale.json()["employee_id"] == employee["id"]

    listing = await client.get("/api/v1/sales", headers=employee_headers)
    assert listing.status_code == 200
    assert [row["id"] for row in listing.json()] == [employee_sale.json()["id"]]

    other_listing = await client.get(
        f"/api/v1/sales?stall_id={stall_b['id']}",
        headers=employee_headers,
    )
    assert other_listing.status_code == 403
    assert other_listing.json()["detail"] == "SOLO_PUESTO_ASIGNADO"

    other_detail = await client.get(
        f"/api/v1/sales/{owner_sale.json()['id']}",
        headers=employee_headers,
    )
    assert other_detail.status_code == 403

    own_detail = await client.get(
        f"/api/v1/sales/{employee_sale.json()['id']}",
        headers=employee_headers,
    )
    assert own_detail.status_code == 200

    other_stall_sale = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall_b,
            session_b,
            [(products["Papas"], 1)],
            4500,
        ),
        headers=employee_headers,
    )
    assert other_stall_sale.status_code == 403
    assert other_stall_sale.json()["detail"] == "SOLO_PUESTO_ASIGNADO"

    other_session = await client.post(
        "/api/v1/day-sessions",
        json={"stall_id": stall_b["id"]},
        headers=employee_headers,
    )
    assert other_session.status_code == 403

    returned = await client.post(
        f"/api/v1/sales/{employee_sale.json()['id']}/returns",
        json={
            "sale_item_id": employee_sale.json()["items"][0]["id"],
            "quantity": 1,
            "reason": "Cliente devolvió",
            "restock": True,
        },
        headers=employee_headers,
    )
    assert returned.status_code == 201, returned.text

    no_sell = await create_employee(
        client,
        owner_token,
        full_name="Ana López",
        nickname="Ana",
        default_stall_id=stall_a["id"],
        can_sell=False,
    )
    no_sell_login = await login_employee(client, no_sell["code"])
    no_sell_headers = auth_headers(no_sell_login["access_token"])

    forbidden_sale = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall_a,
            session_a,
            [(products["Papas"], 1)],
            4500,
        ),
        headers=no_sell_headers,
    )
    assert forbidden_sale.status_code == 403
    assert forbidden_sale.json()["detail"] == "SIN_PERMISO_VENTA"

    forbidden_return = await client.post(
        f"/api/v1/sales/{employee_sale.json()['id']}/returns",
        json={
            "sale_item_id": employee_sale.json()["items"][0]["id"],
            "quantity": 1,
            "reason": "Sin permiso",
            "restock": True,
        },
        headers=no_sell_headers,
    )
    assert forbidden_return.status_code == 403
    assert forbidden_return.json()["detail"] == "SIN_PERMISO_VENTA"


async def test_cross_tenant_sales_sessions_and_returns_are_404(
    client: AsyncClient,
) -> None:
    owner_a, stall_a, products_a, session_a = await _scenario(
        client,
        "sale-tenant-a@example.com",
    )
    headers_a = auth_headers(owner_a["access_token"])

    sale = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall_a,
            session_a,
            [(products_a["Papas"], 1)],
            4500,
        ),
        headers=headers_a,
    )
    assert sale.status_code == 201, sale.text
    sale_body = sale.json()

    owner_b = await register_owner(
        client,
        email="sale-tenant-b@example.com",
        business_name="Negocio B",
    )
    headers_b = auth_headers(owner_b["access_token"])

    cross_sale = await client.post(
        "/api/v1/sales",
        json=_sale_payload(
            stall_a,
            session_a,
            [(products_a["Papas"], 1)],
            4500,
        ),
        headers=headers_b,
    )
    assert cross_sale.status_code == 404
    assert cross_sale.json()["detail"] == "SESION_NO_ENCONTRADA"

    cross_listing = await client.get(
        f"/api/v1/sales?stall_id={stall_a['id']}",
        headers=headers_b,
    )
    assert cross_listing.status_code == 403
    assert cross_listing.json()["detail"] == "NEGOCIO_AJENO"

    cross_detail = await client.get(
        f"/api/v1/sales/{sale_body['id']}",
        headers=headers_b,
    )
    assert cross_detail.status_code == 404

    cross_return = await client.post(
        f"/api/v1/sales/{sale_body['id']}/returns",
        json={
            "sale_item_id": sale_body["items"][0]["id"],
            "quantity": 1,
            "reason": "Ajeno",
            "restock": True,
        },
        headers=headers_b,
    )
    assert cross_return.status_code == 404

    cross_close = await client.post(
        f"/api/v1/day-sessions/{session_a['id']}/close",
        headers=headers_b,
    )
    assert cross_close.status_code == 404

    cross_sessions = await client.get(
        f"/api/v1/day-sessions/current?stall_id={stall_a['id']}",
        headers=headers_b,
    )
    assert cross_sessions.status_code == 403
    assert cross_sessions.json()["detail"] == "NEGOCIO_AJENO"

    own_listing = await client.get("/api/v1/sales", headers=headers_b)
    assert own_listing.status_code == 200
    assert own_listing.json() == []


async def test_sale_request_validation_rejects_duplicates_and_short_key(
    client: AsyncClient,
) -> None:
    owner, stall, products, session = await _scenario(
        client,
        "sale-validation@example.com",
    )
    headers = auth_headers(owner["access_token"])

    duplicate_products = _sale_payload(
        stall,
        session,
        [(products["Papas"], 1), (products["Papas"], 2)],
        13500,
    )
    response = await client.post(
        "/api/v1/sales",
        json=duplicate_products,
        headers=headers,
    )
    assert response.status_code == 422

    short_key = _sale_payload(
        stall,
        session,
        [(products["Papas"], 1)],
        4500,
        key="corta",
    )
    response = await client.post(
        "/api/v1/sales",
        json=short_key,
        headers=headers,
    )
    assert response.status_code == 422
