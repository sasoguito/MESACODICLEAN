from httpx import AsyncClient

from tests.helpers import (
    auth_headers,
    create_employee,
    create_product,
    login_employee,
    register_owner,
    seed_demo,
)


async def test_seed_demo_is_idempotent_and_creates_demo_stock(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="seed@example.com")
    headers = auth_headers(owner["access_token"])

    await create_product(
        client,
        owner["access_token"],
        name="Prueba Auditoría",
        price_cents=1,
    )

    first = await seed_demo(client, owner["access_token"], initial_stock=50)
    assert first["created_stalls"] == 1
    assert first["created_products"] == 2
    assert first["stall"]["name"] == "Puesto principal"
    assert {product["name"] for product in first["products"]} == {
        "Papas",
        "Chicharrones",
    }
    assert {product["price_cents"] for product in first["products"]} == {
        4500,
        3000,
    }

    stock = await client.get(
        f"/api/v1/stock?stall_id={first['stall']['id']}", headers=headers
    )
    assert stock.status_code == 200
    levels = stock.json()
    assert len(levels) == 2
    assert {level["quantity"] for level in levels} == {50}

    visible = await client.get("/api/v1/products", headers=headers)
    assert visible.status_code == 200
    assert {product["name"] for product in visible.json()} == {
        "Papas",
        "Chicharrones",
    }

    second = await seed_demo(client, owner["access_token"], initial_stock=50)
    assert second["created_stalls"] == 0
    assert second["created_products"] == 0
    assert second["stall"]["id"] == first["stall"]["id"]
    assert {product["id"] for product in second["products"]} == {
        product["id"] for product in first["products"]
    }

    stalls = await client.get("/api/v1/stalls", headers=headers)
    products = await client.get("/api/v1/products", headers=headers)
    stock_after = await client.get(
        f"/api/v1/stock?stall_id={first['stall']['id']}", headers=headers
    )
    assert len(stalls.json()) == 1
    assert len(products.json()) == 2
    assert len(stock_after.json()) == 2


async def test_seed_demo_requires_owner(client: AsyncClient) -> None:
    owner = await register_owner(client, email="seed-employee@example.com")
    employee = await create_employee(client, owner["access_token"])
    login = await login_employee(client, employee["code"])

    response = await client.post(
        "/api/v1/businesses/me/seed-demo",
        headers=auth_headers(login["access_token"]),
    )
    assert response.status_code == 403


async def test_cleanup_catalog_archives_junk_without_touching_real_skus(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="cleanup@example.com")
    headers = auth_headers(owner["access_token"])

    keep = await create_product(
        client,
        owner["access_token"],
        name="Tacos",
        price_cents=2500,
    )
    await create_product(
        client,
        owner["access_token"],
        name="Prueba Auditoría",
        price_cents=1,
    )
    await create_product(
        client,
        owner["access_token"],
        name="Penny",
        price_cents=1,
    )

    response = await client.post(
        "/api/v1/businesses/me/cleanup-catalog",
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert response.json()["archived_products"] == 2

    visible = await client.get("/api/v1/products", headers=headers)
    assert visible.status_code == 200
    names = {product["name"] for product in visible.json()}
    assert names == {"Tacos"}
    assert keep["id"] in {product["id"] for product in visible.json()}


async def test_cleanup_catalog_requires_owner(client: AsyncClient) -> None:
    owner = await register_owner(client, email="cleanup-employee@example.com")
    employee = await create_employee(client, owner["access_token"])
    login = await login_employee(client, employee["code"])

    response = await client.post(
        "/api/v1/businesses/me/cleanup-catalog",
        headers=auth_headers(login["access_token"]),
    )
    assert response.status_code == 403
