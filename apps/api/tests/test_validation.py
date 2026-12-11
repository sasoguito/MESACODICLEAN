from httpx import AsyncClient

from tests.helpers import auth_headers, owner_payload, register_owner


async def test_register_rejects_invalid_phone(client: AsyncClient) -> None:
    payload = owner_payload(email="phone@example.com")
    payload["owner_phone"] = "123"
    response = await client.post("/api/v1/auth/register-owner", json=payload)
    assert response.status_code == 400
    assert str(response.json()["detail"]).startswith("VALIDATION:")


async def test_register_rejects_short_password(client: AsyncClient) -> None:
    payload = owner_payload(email="short@example.com")
    payload["password"] = "corta"
    response = await client.post("/api/v1/auth/register-owner", json=payload)
    assert response.status_code == 400
    assert str(response.json()["detail"]).startswith("VALIDATION:")


async def test_employee_rejects_invalid_phone(client: AsyncClient) -> None:
    owner = await register_owner(client, email="owner7@example.com")
    response = await client.post(
        "/api/v1/employees",
        json={"full_name": "Juan", "nickname": "Juan", "phone": "abc"},
        headers=auth_headers(owner["access_token"]),
    )
    assert response.status_code == 422


async def test_protected_route_requires_bearer_token(client: AsyncClient) -> None:
    response = await client.get("/api/v1/businesses/me")
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
