from httpx import AsyncClient

from tests.helpers import (
    auth_headers,
    create_employee,
    create_product,
    create_stall,
    login_employee,
    register_owner,
)


async def test_owner_creates_stall_and_product(client: AsyncClient) -> None:
    owner = await register_owner(client, email="catalog-owner@example.com")
    headers = auth_headers(owner["access_token"])

    stall = await create_stall(client, owner["access_token"], name="Puesto Centro")
    assert stall["business_id"] == owner["business"]["id"]
    assert stall["name"] == "Puesto Centro"
    assert stall["is_active"] is True

    product = await create_product(
        client,
        owner["access_token"],
        name="Papas",
        price_cents=4500,
    )
    assert product["business_id"] == owner["business"]["id"]
    assert product["price_cents"] == 4500
    assert product["is_available"] is True

    stalls = await client.get("/api/v1/stalls", headers=headers)
    products = await client.get("/api/v1/products", headers=headers)
    assert stalls.status_code == 200
    assert products.status_code == 200
    assert [item["id"] for item in stalls.json()] == [stall["id"]]
    assert [item["id"] for item in products.json()] == [product["id"]]


async def test_duplicate_stall_and_product_return_409(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="duplicate-catalog@example.com")
    headers = auth_headers(owner["access_token"])
    await create_stall(client, owner["access_token"], name="Puesto Centro")
    await create_product(client, owner["access_token"], name="Papas")

    duplicate_stall = await client.post(
        "/api/v1/stalls",
        json={"name": "Puesto Centro"},
        headers=headers,
    )
    assert duplicate_stall.status_code == 409
    assert duplicate_stall.json()["detail"] == "PUESTO_DUPLICADO"

    duplicate_product = await client.post(
        "/api/v1/products",
        json={"name": "Papas", "price_cents": 5000},
        headers=headers,
    )
    assert duplicate_product.status_code == 409
    assert duplicate_product.json()["detail"] == "PRODUCTO_DUPLICADO"


async def test_employee_sees_only_assigned_stall_but_all_products(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="catalog-employee@example.com")
    stall_a = await create_stall(
        client, owner["access_token"], name="Puesto Centro"
    )
    stall_b = await create_stall(
        client, owner["access_token"], name="Puesto Norte"
    )
    product_a = await create_product(
        client, owner["access_token"], name="Papas"
    )
    product_b = await create_product(
        client,
        owner["access_token"],
        name="Plátanos",
        price_cents=4500,
    )
    employee = await create_employee(
        client,
        owner["access_token"],
        default_stall_id=stall_a["id"],
    )
    login = await login_employee(client, employee["code"])
    headers = auth_headers(login["access_token"])

    stalls = await client.get("/api/v1/stalls", headers=headers)
    assert [item["id"] for item in stalls.json()] == [stall_a["id"]]

    other_stall = await client.get(
        f"/api/v1/stalls/{stall_b['id']}", headers=headers
    )
    assert other_stall.status_code == 403

    products = await client.get("/api/v1/products", headers=headers)
    assert {item["id"] for item in products.json()} == {
        product_a["id"],
        product_b["id"],
    }

    create_stall_attempt = await client.post(
        "/api/v1/stalls",
        json={"name": "Puesto Nuevo"},
        headers=headers,
    )
    assert create_stall_attempt.status_code == 403

    create_product_attempt = await client.post(
        "/api/v1/products",
        json={"name": "Nuevo", "price_cents": 1000},
        headers=headers,
    )
    assert create_product_attempt.status_code == 403

    patch_product_attempt = await client.patch(
        f"/api/v1/products/{product_a['id']}",
        json={"price_cents": 9000},
        headers=headers,
    )
    assert patch_product_attempt.status_code == 403


async def test_cross_tenant_catalog_is_404(client: AsyncClient) -> None:
    owner_a = await register_owner(
        client, email="catalog-a@example.com", business_name="Negocio A"
    )
    owner_b = await register_owner(
        client, email="catalog-b@example.com", business_name="Negocio B"
    )
    stall_a = await create_stall(
        client, owner_a["access_token"], name="Puesto A"
    )
    product_a = await create_product(
        client, owner_a["access_token"], name="Producto A"
    )
    headers_b = auth_headers(owner_b["access_token"])

    stall_cross = await client.get(f"/api/v1/stalls/{stall_a['id']}", headers=headers_b)
    assert stall_cross.status_code == 403
    assert stall_cross.json()["detail"] == "NEGOCIO_AJENO"
    product_cross = await client.get(
        f"/api/v1/products/{product_a['id']}", headers=headers_b
    )
    assert product_cross.status_code == 403
    assert product_cross.json()["detail"] == "NEGOCIO_AJENO"
    assert (
        await client.patch(
            f"/api/v1/stalls/{stall_a['id']}",
            json={"name": "Robado"},
            headers=headers_b,
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/v1/products/{product_a['id']}",
            json={"price_cents": 1},
            headers=headers_b,
        )
    ).status_code == 403
    assert (
        await client.get(
            f"/api/v1/stock?stall_id={stall_a['id']}", headers=headers_b
        )
    ).status_code == 403
    assert (
        await client.post(
            "/api/v1/inventory/entries",
            json={
                "stall_id": stall_a["id"],
                "product_id": product_a["id"],
                "mode": "unidad",
                "units": 1,
            },
            headers=headers_b,
        )
    ).status_code == 403


async def test_product_availability_and_update(client: AsyncClient) -> None:
    owner = await register_owner(client, email="availability@example.com")
    headers = auth_headers(owner["access_token"])
    product = await create_product(
        client,
        owner["access_token"],
        name="Chicharrones",
        price_cents=3000,
    )

    sold_out = await client.post(
        f"/api/v1/products/{product['id']}/sold-out",
        headers=headers,
    )
    assert sold_out.status_code == 200
    assert sold_out.json()["is_available"] is False

    available_only = await client.get(
        "/api/v1/products?available_only=true", headers=headers
    )
    assert available_only.json() == []

    update = await client.patch(
        f"/api/v1/products/{product['id']}",
        json={
            "price_cents": 3500,
            "category": "Comida",
            "photo_url": "https://cdn.example.com/chicharrones.jpg",
            "is_available": True,
        },
        headers=headers,
    )
    assert update.status_code == 200
    assert update.json()["price_cents"] == 3500
    assert update.json()["category"] == "Comida"
    assert update.json()["is_available"] is True

    available = await client.post(
        f"/api/v1/products/{product['id']}/available",
        headers=headers,
    )
    assert available.status_code == 200
    assert available.json()["is_available"] is True

    deleted = await client.delete(
        f"/api/v1/products/{product['id']}", headers=headers
    )
    assert deleted.status_code == 204
    after_delete = await client.get(
        f"/api/v1/products/{product['id']}", headers=headers
    )
    assert after_delete.json()["is_available"] is False
    assert after_delete.json()["archived_at"] is not None
    listed = await client.get("/api/v1/products", headers=headers)
    assert product["id"] not in [item["id"] for item in listed.json()]

    employee = await create_employee(client, owner["access_token"])
    employee_login = await login_employee(client, employee["code"])
    emp_headers = auth_headers(employee_login["access_token"])
    for method, path, json_payload in [
        ("post", "/api/v1/products", {"name": "Hack", "price_cents": 1000}),
        ("patch", f"/api/v1/products/{product['id']}", {"is_available": False}),
        ("post", f"/api/v1/products/{product['id']}/sold-out", None),
        ("post", f"/api/v1/products/{product['id']}/available", None),
        ("delete", f"/api/v1/products/{product['id']}", None),
    ]:
        forbidden = await client.request(
            method, path, json=json_payload, headers=emp_headers
        )
        assert forbidden.status_code == 403, forbidden.text
        assert forbidden.json()["detail"] == "SOLO_DUENO"


async def test_stall_update_and_soft_delete(client: AsyncClient) -> None:
    owner = await register_owner(client, email="stall-update@example.com")
    headers = auth_headers(owner["access_token"])
    stall = await create_stall(client, owner["access_token"], name="Puesto Centro")
    product = await create_product(client, owner["access_token"], name="Papas")

    update = await client.patch(
        f"/api/v1/stalls/{stall['id']}",
        json={"name": "Puesto Reforma", "address": "Av. Reforma 500"},
        headers=headers,
    )
    assert update.status_code == 200
    assert update.json()["name"] == "Puesto Reforma"
    assert update.json()["address"] == "Av. Reforma 500"

    deleted = await client.delete(
        f"/api/v1/stalls/{stall['id']}", headers=headers
    )
    assert deleted.status_code == 204

    fetched = await client.get(f"/api/v1/stalls/{stall['id']}", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["is_active"] is False

    entry = await client.post(
        "/api/v1/inventory/entries",
        json={
            "stall_id": stall["id"],
            "product_id": product["id"],
            "mode": "unidad",
            "units": 1,
        },
        headers=headers,
    )
    assert entry.status_code == 409
    assert entry.json()["detail"] == "PUESTO_INACTIVO"
