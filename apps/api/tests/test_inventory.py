from typing import Any

from httpx import AsyncClient

from tests.helpers import (
    auth_headers,
    create_employee,
    create_stall,
    login_employee,
    register_owner,
    seed_demo,
)


async def _entry(
    client: AsyncClient,
    token: str,
    stall_id: str,
    product_id: str,
    **fields: Any,
) -> dict[str, Any]:
    payload = {
        "stall_id": stall_id,
        "product_id": product_id,
        **fields,
    }
    response = await client.post(
        "/api/v1/inventory/entries",
        json=payload,
        headers=auth_headers(token),
    )
    assert response.status_code == 201, response.text
    return response.json()


async def _seed_with_product(
    client: AsyncClient,
    email: str,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    owner = await register_owner(client, email=email)
    demo = await seed_demo(client, owner["access_token"])
    product = next(
        item for item in demo["products"] if item["name"] == "Papas"
    )
    return owner, demo["stall"], product


async def test_entry_by_boxes_units_and_custom_box(client: AsyncClient) -> None:
    owner, stall, product = await _seed_with_product(
        client, "inventory-boxes@example.com"
    )
    token = owner["access_token"]

    first = await _entry(
        client,
        token,
        stall["id"],
        product["id"],
        mode="caja",
        boxes=3,
        box_size="20",
    )
    assert first["movement"]["quantity_delta"] == 60
    assert first["movement"]["box_type"] == "20"
    assert first["movement"]["boxes"] == 3
    assert first["movement"]["box_units"] == 20
    assert first["stock"]["quantity"] == 60

    second = await _entry(
        client,
        token,
        stall["id"],
        product["id"],
        mode="caja",
        boxes=2,
        box_size="10",
    )
    assert second["stock"]["quantity"] == 80

    third = await _entry(
        client,
        token,
        stall["id"],
        product["id"],
        mode="caja",
        boxes=1,
        box_size="5",
    )
    assert third["stock"]["quantity"] == 85

    custom = await _entry(
        client,
        token,
        stall["id"],
        product["id"],
        mode="caja",
        boxes=2,
        box_size="personalizada",
        box_units=7,
    )
    assert custom["movement"]["quantity_delta"] == 14
    assert custom["movement"]["box_type"] == "personalizada"
    assert custom["movement"]["box_units"] == 7
    assert custom["stock"]["quantity"] == 99

    unit = await _entry(
        client,
        token,
        stall["id"],
        product["id"],
        mode="unidad",
        units=1,
    )
    assert unit["movement"]["quantity_delta"] == 1
    assert unit["movement"]["box_type"] == "unidad"
    assert unit["movement"]["box_units"] == 1
    assert unit["stock"]["quantity"] == 100

    stock = await client.get(
        f"/api/v1/stock?stall_id={stall['id']}&product_id={product['id']}",
        headers=auth_headers(token),
    )
    assert stock.status_code == 200
    assert stock.json()[0]["quantity"] == 100

    movements = await client.get(
        f"/api/v1/inventory/movements?product_id={product['id']}&limit=10",
        headers=auth_headers(token),
    )
    assert movements.status_code == 200
    entries = movements.json()
    assert len(entries) == 5
    assert {item["movement_type"] for item in entries} == {"entrada"}
    assert sum(item["quantity_delta"] for item in entries) == 100


async def test_entry_validation_rejects_invalid_box_payload(
    client: AsyncClient,
) -> None:
    owner, stall, product = await _seed_with_product(
        client, "inventory-validation@example.com"
    )
    headers = auth_headers(owner["access_token"])
    base = {"stall_id": stall["id"], "product_id": product["id"]}

    missing_size = await client.post(
        "/api/v1/inventory/entries",
        json={**base, "mode": "caja", "boxes": 2},
        headers=headers,
    )
    assert missing_size.status_code == 422

    missing_custom_units = await client.post(
        "/api/v1/inventory/entries",
        json={**base, "mode": "caja", "boxes": 2, "box_size": "personalizada"},
        headers=headers,
    )
    assert missing_custom_units.status_code == 422

    unit_with_box = await client.post(
        "/api/v1/inventory/entries",
        json={**base, "mode": "unidad", "units": 1, "boxes": 1},
        headers=headers,
    )
    assert unit_with_box.status_code == 422

    zero_units = await client.post(
        "/api/v1/inventory/entries",
        json={**base, "mode": "unidad", "units": 0},
        headers=headers,
    )
    assert zero_units.status_code == 422


async def test_stock_is_separate_per_stall(client: AsyncClient) -> None:
    owner, stall_a, product = await _seed_with_product(
        client, "inventory-stalls@example.com"
    )
    stall_b = await create_stall(
        client, owner["access_token"], name="Puesto Norte"
    )
    token = owner["access_token"]

    await _entry(
        client, token, stall_a["id"], product["id"], mode="unidad", units=10
    )
    await _entry(
        client, token, stall_b["id"], product["id"], mode="unidad", units=4
    )

    all_stock = await client.get(
        f"/api/v1/stock?product_id={product['id']}",
        headers=auth_headers(token),
    )
    assert all_stock.status_code == 200
    by_stall = {row["stall_id"]: row["quantity"] for row in all_stock.json()}
    assert by_stall == {stall_a["id"]: 10, stall_b["id"]: 4}

    stock_b = await client.get(
        f"/api/v1/stock?stall_id={stall_b['id']}&product_id={product['id']}",
        headers=auth_headers(token),
    )
    assert stock_b.json()[0]["quantity"] == 4


async def test_waste_deducts_stock_and_blocks_insufficient(
    client: AsyncClient,
) -> None:
    owner, stall, product = await _seed_with_product(
        client, "inventory-waste@example.com"
    )
    token = owner["access_token"]
    await _entry(
        client, token, stall["id"], product["id"], mode="unidad", units=10
    )

    waste = await client.post(
        "/api/v1/inventory/waste",
        json={
            "stall_id": stall["id"],
            "product_id": product["id"],
            "quantity": 3,
            "reason": "vencido",
            "note": "Se venció una bolsa",
        },
        headers=auth_headers(token),
    )
    assert waste.status_code == 200, waste.text
    body = waste.json()
    assert body["movement"]["movement_type"] == "merma"
    assert body["movement"]["quantity_delta"] == -3
    assert body["movement"]["reason"] == "vencido"
    assert body["stock"]["quantity"] == 7

    insufficient = await client.post(
        "/api/v1/inventory/waste",
        json={
            "stall_id": stall["id"],
            "product_id": product["id"],
            "quantity": 8,
            "reason": "roto",
        },
        headers=auth_headers(token),
    )
    assert insufficient.status_code == 409
    assert insufficient.json()["detail"] == "STOCK_INSUFICIENTE"

    stock = await client.get(
        f"/api/v1/stock?stall_id={stall['id']}&product_id={product['id']}",
        headers=auth_headers(token),
    )
    assert stock.json()[0]["quantity"] == 7


async def test_return_adds_stock_without_an_existing_level(
    client: AsyncClient,
) -> None:
    owner, stall, product = await _seed_with_product(
        client, "inventory-return@example.com"
    )
    token = owner["access_token"]

    response = await client.post(
        "/api/v1/inventory/returns",
        json={
            "stall_id": stall["id"],
            "product_id": product["id"],
            "quantity": 5,
            "reason": "Cliente devolvió producto",
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["movement"]["movement_type"] == "devolucion"
    assert body["movement"]["quantity_delta"] == 5
    assert body["stock"]["quantity"] == 5


async def test_employee_permissions_and_own_stall_inventory(
    client: AsyncClient,
) -> None:
    owner, stall_a, product = await _seed_with_product(
        client, "inventory-employee@example.com"
    )
    stall_b = await create_stall(
        client, owner["access_token"], name="Puesto Norte"
    )
    employee = await create_employee(
        client,
        owner["access_token"],
        default_stall_id=stall_a["id"],
        can_log_merchandise=False,
        can_log_waste_expense=True,
        can_sell=True,
    )
    login = await login_employee(client, employee["code"])
    employee_headers = auth_headers(login["access_token"])
    owner_headers = auth_headers(owner["access_token"])

    forbidden_entry = await client.post(
        "/api/v1/inventory/entries",
        json={
            "stall_id": stall_a["id"],
            "product_id": product["id"],
            "mode": "unidad",
            "units": 1,
        },
        headers=employee_headers,
    )
    assert forbidden_entry.status_code == 403
    assert forbidden_entry.json()["detail"] == "SIN_PERMISO_MERCANCIA"

    await _entry(
        client,
        owner["access_token"],
        stall_a["id"],
        product["id"],
        mode="unidad",
        units=10,
    )

    waste = await client.post(
        "/api/v1/inventory/waste",
        json={
            "stall_id": stall_a["id"],
            "product_id": product["id"],
            "quantity": 2,
            "reason": "consumo_empleado",
        },
        headers=employee_headers,
    )
    assert waste.status_code == 200, waste.text

    returned = await client.post(
        "/api/v1/inventory/returns",
        json={
            "stall_id": stall_a["id"],
            "product_id": product["id"],
            "quantity": 1,
        },
        headers=employee_headers,
    )
    assert returned.status_code == 200, returned.text

    other_stall_entry = await client.post(
        "/api/v1/inventory/entries",
        json={
            "stall_id": stall_b["id"],
            "product_id": product["id"],
            "mode": "unidad",
            "units": 1,
        },
        headers=employee_headers,
    )
    assert other_stall_entry.status_code == 403
    assert other_stall_entry.json()["detail"] == "SOLO_PUESTO_ASIGNADO"

    own_stock = await client.get("/api/v1/stock", headers=employee_headers)
    assert own_stock.status_code == 200
    own_stock_rows = own_stock.json()
    assert len(own_stock_rows) == 3
    assert {row["stall_id"] for row in own_stock_rows} == {stall_a["id"]}
    papas_stock = next(
        row for row in own_stock_rows if row["product_id"] == product["id"]
    )
    assert papas_stock["quantity"] == 9

    other_stock = await client.get(
        f"/api/v1/stock?stall_id={stall_b['id']}",
        headers=employee_headers,
    )
    assert other_stock.status_code == 403

    movements = await client.get(
        "/api/v1/inventory/movements", headers=employee_headers
    )
    assert movements.status_code == 200
    assert len(movements.json()) == 3

    other_movements = await client.get(
        f"/api/v1/inventory/movements?stall_id={stall_b['id']}",
        headers=employee_headers,
    )
    assert other_movements.status_code == 403

    products = await client.get(
        "/api/v1/products", headers=employee_headers
    )
    assert products.status_code == 200

    owner_stock = await client.get(
        f"/api/v1/stock?product_id={product['id']}",
        headers=owner_headers,
    )
    assert owner_stock.status_code == 200


async def test_cross_tenant_inventory_is_404(client: AsyncClient) -> None:
    owner_a, stall_a, product_a = await _seed_with_product(
        client, "inventory-a@example.com"
    )
    owner_b = await register_owner(
        client, email="inventory-b@example.com", business_name="Negocio B"
    )
    headers_b = auth_headers(owner_b["access_token"])

    entry = await client.post(
        "/api/v1/inventory/entries",
        json={
            "stall_id": stall_a["id"],
            "product_id": product_a["id"],
            "mode": "unidad",
            "units": 1,
        },
        headers=headers_b,
    )
    assert entry.status_code == 403
    assert entry.json()["detail"] == "NEGOCIO_AJENO"

    waste = await client.post(
        "/api/v1/inventory/waste",
        json={
            "stall_id": stall_a["id"],
            "product_id": product_a["id"],
            "quantity": 1,
            "reason": "roto",
        },
        headers=headers_b,
    )
    assert waste.status_code == 403

    stock = await client.get(
        f"/api/v1/stock?stall_id={stall_a['id']}", headers=headers_b
    )
    assert stock.status_code == 403

    movements = await client.get(
        f"/api/v1/inventory/movements?stall_id={stall_a['id']}",
        headers=headers_b,
    )
    assert movements.status_code == 403

    owner_a_stock = await client.get(
        "/api/v1/stock", headers=auth_headers(owner_a["access_token"])
    )
    assert owner_a_stock.status_code == 200


async def test_movement_filters(client: AsyncClient) -> None:
    owner, stall, product = await _seed_with_product(
        client, "inventory-filters@example.com"
    )
    token = owner["access_token"]
    await _entry(
        client, token, stall["id"], product["id"], mode="unidad", units=10
    )
    await client.post(
        "/api/v1/inventory/waste",
        json={
            "stall_id": stall["id"],
            "product_id": product["id"],
            "quantity": 2,
            "reason": "roto",
        },
        headers=auth_headers(token),
    )
    await client.post(
        "/api/v1/inventory/returns",
        json={
            "stall_id": stall["id"],
            "product_id": product["id"],
            "quantity": 1,
        },
        headers=auth_headers(token),
    )

    waste_only = await client.get(
        "/api/v1/inventory/movements?movement_type=merma",
        headers=auth_headers(token),
    )
    assert waste_only.status_code == 200
    assert [item["movement_type"] for item in waste_only.json()] == ["merma"]

    paged = await client.get(
        "/api/v1/inventory/movements?limit=1&offset=1",
        headers=auth_headers(token),
    )
    assert paged.status_code == 200
    assert len(paged.json()) == 1

    invalid_type = await client.get(
        "/api/v1/inventory/movements?movement_type=otro",
        headers=auth_headers(token),
    )
    assert invalid_type.status_code == 422
