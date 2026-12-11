from datetime import date, timedelta

from httpx import AsyncClient

from tests.helpers import auth_headers, create_stall, register_owner


async def test_create_list_and_mark_credit_paid(client: AsyncClient) -> None:
    owner = await register_owner(client, email="fiado@example.com")
    token = owner["access_token"]
    stall = await create_stall(client, token, name="Puesto Fiado")
    due = (date.today() + timedelta(days=7)).isoformat()

    created = await client.post(
        "/api/v1/credits",
        json={
            "customer_name": "Juan",
            "amount_cents": 15501,
            "due_date": due,
            "stall_id": stall["id"],
            "note": "2×Papas",
        },
        headers=auth_headers(token),
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["customer_name"] == "Juan"
    assert body["amount_cents"] == 15501
    assert body["status"] == "pending"
    assert body["stall_id"] == stall["id"]

    pending = await client.get(
        "/api/v1/credits?status=pending",
        headers=auth_headers(token),
    )
    assert pending.status_code == 200
    assert [item["id"] for item in pending.json()] == [body["id"]]

    paid = await client.post(
        f"/api/v1/credits/{body['id']}/pay",
        headers=auth_headers(token),
    )
    assert paid.status_code == 200
    assert paid.json()["status"] == "paid"
    assert paid.json()["paid_at"] is not None

    remaining = await client.get(
        "/api/v1/credits?status=pending",
        headers=auth_headers(token),
    )
    assert remaining.json() == []

    all_credits = await client.get(
        "/api/v1/credits?status=all",
        headers=auth_headers(token),
    )
    assert len(all_credits.json()) == 1
    assert all_credits.json()[0]["status"] == "paid"


async def test_invalid_product_category_rejected(client: AsyncClient) -> None:
    owner = await register_owner(client, email="categoria@example.com")
    response = await client.post(
        "/api/v1/products",
        json={"name": "Algo", "price_cents": 100, "category": "Snacks"},
        headers=auth_headers(owner["access_token"]),
    )
    assert response.status_code == 422
