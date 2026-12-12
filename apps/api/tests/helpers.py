from typing import Any

from httpx import AsyncClient

# Default password used by register_owner / owner_payload in tests.
OWNER_TEST_PASSWORD = "secreto123"


def owner_payload(
    *,
    email: str = "owner@example.com",
    business_name: str = "Papas El Güero",
    password: str = OWNER_TEST_PASSWORD,
    mode: str = "solo",
    photo_url: str | None = None,
) -> dict[str, Any]:
    return {
        "business_name": business_name,
        "mode": mode,
        "owner_name": "Ramón Orraca",
        "email": email,
        "password": password,
        "owner_phone": "+52 55 1234 5678",
        "backup_phone": "+52 55 8765 4321",
        "photo_url": photo_url,
        "street": "Av. Reforma 123",
        "colony": "Centro",
        "municipality": "Cuauhtémoc",
        "reference": "Frente al mercado",
        "business_phone": "+52 55 1111 2222",
        "schedule": {
            "days": ["mon", "tue", "wed", "thu", "fri", "sat"],
            "open": "09:00",
            "close": "20:00",
        },
        "timezone": "America/Mexico_City",
    }


async def register_owner(client: AsyncClient, **overrides: Any) -> dict[str, Any]:
    payload = owner_payload(**overrides)
    response = await client.post("/api/v1/auth/register-owner", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def create_employee(
    client: AsyncClient,
    owner_token: str,
    **overrides: Any,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "full_name": "Juan Pérez",
        "nickname": "Juan",
        "phone": "+52 55 2222 3333",
        "backup_phone": "+52 55 4444 5555",
        "address": "Calle 5, Centro",
        "emergency_contact": "María Pérez +52 55 6666 7777",
        "can_sell": True,
        "can_log_waste_expense": True,
        "can_log_merchandise": False,
    }
    payload.update(overrides)
    response = await client.post(
        "/api/v1/employees",
        json=payload,
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 201, response.text
    return response.json()


async def login_employee(client: AsyncClient, code: str) -> dict[str, Any]:
    response = await client.post(
        "/api/v1/auth/employee/login",
        json={"code": code},
    )
    assert response.status_code == 200, response.text
    return response.json()


async def create_stall(
    client: AsyncClient,
    owner_token: str,
    *,
    name: str = "Puesto Centro",
    address: str | None = "Calle 1, Centro",
    schedule: dict[str, Any] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {"name": name}
    if address is not None:
        payload["address"] = address
    if schedule is not None:
        payload["schedule"] = schedule
    response = await client.post(
        "/api/v1/stalls",
        json=payload,
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 201, response.text
    return response.json()


async def create_product(
    client: AsyncClient,
    owner_token: str,
    *,
    name: str = "Papas",
    price_cents: int = 4500,
    category: str | None = "Comida",
    photo_url: str | None = None,
    is_available: bool = True,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "name": name,
        "price_cents": price_cents,
        "category": category,
        "photo_url": photo_url,
        "is_available": is_available,
    }
    response = await client.post(
        "/api/v1/products",
        json=payload,
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 201, response.text
    return response.json()


async def seed_demo(
    client: AsyncClient,
    owner_token: str,
    *,
    initial_stock: int = 0,
) -> dict[str, Any]:
    """Tests default to empty shelves; the app UI uses API default (50)."""
    response = await client.post(
        f"/api/v1/businesses/me/seed-demo?initial_stock={initial_stock}",
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 200, response.text
    return response.json()


async def open_day_session(
    client: AsyncClient,
    token: str,
    stall_id: str,
    *,
    opening_cash_cents: int = 0,
) -> dict[str, Any]:
    response = await client.post(
        "/api/v1/day-sessions",
        json={
            "stall_id": stall_id,
            "opening_cash_cents": opening_cash_cents,
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 201, response.text
    return response.json()


async def add_stock(
    client: AsyncClient,
    token: str,
    stall_id: str,
    product_id: str,
    units: int,
) -> dict[str, Any]:
    response = await client.post(
        "/api/v1/inventory/entries",
        json={
            "stall_id": stall_id,
            "product_id": product_id,
            "mode": "unidad",
            "units": units,
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 201, response.text
    return response.json()
