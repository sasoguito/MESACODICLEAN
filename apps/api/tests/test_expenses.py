from datetime import date
from typing import Any

from httpx import AsyncClient

from tests.helpers import (
    auth_headers,
    create_employee,
    create_stall,
    login_employee,
    register_owner,
)


async def _create_expense(
    client: AsyncClient,
    token: str,
    stall_id: str,
    **fields: Any,
) -> dict[str, Any]:
    payload = {"stall_id": stall_id, **fields}
    response = await client.post(
        "/api/v1/expenses",
        json=payload,
        headers=auth_headers(token),
    )
    assert response.status_code == 201, response.text
    return response.json()


async def test_create_list_and_filter_expenses(client: AsyncClient) -> None:
    owner = await register_owner(client, email="expenses@example.com")
    stall = await create_stall(client, owner["access_token"], name="Puesto Centro")
    token = owner["access_token"]

    expense = await _create_expense(
        client,
        token,
        stall["id"],
        amount_cents=2500,
        concept="Hielo",
        category="Insumos",
        payment_source="cash",
        note="Bolsa de hielo",
    )
    assert expense["business_id"] == owner["business"]["id"]
    assert expense["stall_id"] == stall["id"]
    assert expense["amount_cents"] == 2500
    assert expense["payment_source"] == "cash"

    listing = await client.get("/api/v1/expenses", headers=auth_headers(token))
    assert listing.status_code == 200
    assert [item["id"] for item in listing.json()] == [expense["id"]]

    filtered = await client.get(
        f"/api/v1/expenses?stall_id={stall['id']}",
        headers=auth_headers(token),
    )
    assert len(filtered.json()) == 1

    in_range = await client.get(
        "/api/v1/expenses?date_from=2000-01-01&date_to=2100-01-01",
        headers=auth_headers(token),
    )
    assert len(in_range.json()) == 1

    out_of_range = await client.get(
        "/api/v1/expenses?date_to=2000-01-01",
        headers=auth_headers(token),
    )
    assert out_of_range.json() == []


async def test_expense_requires_permission_and_own_stall(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="expenses-employee@example.com")
    stall_a = await create_stall(
        client, owner["access_token"], name="Puesto Centro"
    )
    stall_b = await create_stall(
        client, owner["access_token"], name="Puesto Norte"
    )

    no_permission = await create_employee(
        client,
        owner["access_token"],
        nickname="Ana",
        default_stall_id=stall_a["id"],
        can_log_waste_expense=False,
    )
    no_permission_login = await login_employee(client, no_permission["code"])
    no_permission_headers = auth_headers(no_permission_login["access_token"])

    denied = await client.post(
        "/api/v1/expenses",
        json={
            "stall_id": stall_a["id"],
            "amount_cents": 1000,
            "concept": "Refresco",
        },
        headers=no_permission_headers,
    )
    assert denied.status_code == 403
    assert denied.json()["detail"] == "SIN_PERMISO_MERMA_GASTO"

    allowed_employee = await create_employee(
        client,
        owner["access_token"],
        full_name="Pedro López",
        nickname="Pedro",
        phone="+52 55 3333 4444",
        default_stall_id=stall_a["id"],
        can_log_waste_expense=True,
    )
    allowed_login = await login_employee(client, allowed_employee["code"])
    allowed_headers = auth_headers(allowed_login["access_token"])

    created = await client.post(
        "/api/v1/expenses",
        json={
            "stall_id": stall_a["id"],
            "amount_cents": 1800,
            "concept": "Hielo",
            "payment_source": "transfer",
        },
        headers=allowed_headers,
    )
    assert created.status_code == 201, created.text

    other_stall = await client.post(
        "/api/v1/expenses",
        json={
            "stall_id": stall_b["id"],
            "amount_cents": 900,
            "concept": "Vaso",
        },
        headers=allowed_headers,
    )
    assert other_stall.status_code == 403

    own_list = await client.get(
        "/api/v1/expenses", headers=allowed_headers
    )
    assert own_list.status_code == 200
    assert len(own_list.json()) == 1
    assert own_list.json()[0]["stall_id"] == stall_a["id"]

    other_list = await client.get(
        f"/api/v1/expenses?stall_id={stall_b['id']}",
        headers=allowed_headers,
    )
    assert other_list.status_code == 403


async def test_cross_tenant_expense_stall_is_404(client: AsyncClient) -> None:
    owner_a = await register_owner(
        client, email="expenses-a@example.com", business_name="Negocio A"
    )
    owner_b = await register_owner(
        client, email="expenses-b@example.com", business_name="Negocio B"
    )
    stall_a = await create_stall(
        client, owner_a["access_token"], name="Puesto A"
    )
    headers_b = auth_headers(owner_b["access_token"])

    create = await client.post(
        "/api/v1/expenses",
        json={
            "stall_id": stall_a["id"],
            "amount_cents": 500,
            "concept": "Robado",
        },
        headers=headers_b,
    )
    assert create.status_code == 403
    assert create.json()["detail"] == "NEGOCIO_AJENO"

    listing = await client.get(
        f"/api/v1/expenses?stall_id={stall_a['id']}",
        headers=headers_b,
    )
    assert listing.status_code == 403

    owner_a_list = await client.get(
        "/api/v1/expenses",
        headers=auth_headers(owner_a["access_token"]),
    )
    assert owner_a_list.status_code == 200
    assert owner_a_list.json() == []


async def test_expense_validation(client: AsyncClient) -> None:
    owner = await register_owner(client, email="expenses-validation@example.com")
    stall = await create_stall(client, owner["access_token"], name="Puesto Centro")
    headers = auth_headers(owner["access_token"])
    base = {"stall_id": stall["id"], "concept": "Hielo"}

    zero = await client.post(
        "/api/v1/expenses",
        json={**base, "amount_cents": 0},
        headers=headers,
    )
    assert zero.status_code == 422

    short_concept = await client.post(
        "/api/v1/expenses",
        json={**base, "concept": "x", "amount_cents": 100},
        headers=headers,
    )
    assert short_concept.status_code == 422

    bad_source = await client.post(
        "/api/v1/expenses",
        json={**base, "amount_cents": 100, "payment_source": "card"},
        headers=headers,
    )
    assert bad_source.status_code == 422

    dates = await client.get(
        f"/api/v1/expenses?date_from={date.today().isoformat()}",
        headers=headers,
    )
    assert dates.status_code == 200
    assert dates.json() == []
