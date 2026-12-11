from httpx import AsyncClient

from tests.helpers import auth_headers, owner_payload, register_owner


async def test_register_owner_creates_business_and_tokens(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/register-owner", json=owner_payload(email="DUEÑO@Example.com")
    )
    assert response.status_code == 201, response.text
    body = response.json()

    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["refresh_token"]
    assert body["expires_in"] > 0
    assert body["user"]["role"] == "owner"
    assert body["user"]["email"] == "dueño@example.com"
    assert body["business"]["name"] == "Papas El Güero"
    assert body["business"]["owner_phone"] == "+525512345678"
    assert body["employee"] is None
    assert "password_hash" not in body["user"]
    assert "argon2" not in response.text

    me = await client.get(
        "/api/v1/auth/me", headers=auth_headers(body["access_token"])
    )
    assert me.status_code == 200
    assert me.json()["business"]["id"] == body["business"]["id"]


async def test_duplicate_email_returns_409(client: AsyncClient) -> None:
    await register_owner(client, email="dup@example.com")
    response = await client.post(
        "/api/v1/auth/register-owner",
        json=owner_payload(email="DUP@example.com"),
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "EMAIL_YA_EXISTE"


async def test_login_success_and_invalid_credentials(client: AsyncClient) -> None:
    registered = await register_owner(client, email="login@example.com")

    ok = await client.post(
        "/api/v1/auth/login",
        json={"email": "LOGIN@example.com", "password": "secreto123"},
    )
    assert ok.status_code == 200
    assert ok.json()["business"]["id"] == registered["business"]["id"]

    wrong = await client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "incorrecta"},
    )
    assert wrong.status_code == 401
    assert wrong.json()["detail"] == "CREDENCIALES_INVALIDAS"

    missing = await client.post(
        "/api/v1/auth/login",
        json={"email": "nadie@example.com", "password": "secreto123"},
    )
    assert missing.status_code == 401


async def test_login_locks_after_five_failures(client: AsyncClient) -> None:
    await register_owner(client, email="bloqueo@example.com")
    for _ in range(4):
        wrong = await client.post(
            "/api/v1/auth/login",
            json={"email": "bloqueo@example.com", "password": "incorrecta"},
        )
        assert wrong.status_code == 401
    locked = await client.post(
        "/api/v1/auth/login",
        json={"email": "bloqueo@example.com", "password": "incorrecta"},
    )
    assert locked.status_code == 403
    assert locked.json()["detail"] == "CUENTA_BLOQUEADA"
    still = await client.post(
        "/api/v1/auth/login",
        json={"email": "bloqueo@example.com", "password": "secreto123"},
    )
    assert still.status_code == 403


async def test_refresh_rotates_and_reuse_detection(client: AsyncClient) -> None:
    registered = await register_owner(client, email="refresh@example.com")
    original = registered["refresh_token"]

    rotated = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": original}
    )
    assert rotated.status_code == 200
    new_token = rotated.json()["refresh_token"]
    assert new_token != original

    reused = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": original}
    )
    assert reused.status_code == 401
    assert reused.json()["detail"] == "REFRESH_REUTILIZADO"

    # Reuse detection revokes the whole family, including the rotated token.
    family_revoked = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": new_token}
    )
    assert family_revoked.status_code == 401


async def test_logout_revokes_refresh_token(client: AsyncClient) -> None:
    registered = await register_owner(client, email="logout@example.com")
    token = registered["refresh_token"]

    logged_out = await client.post(
        "/api/v1/auth/logout", json={"refresh_token": token}
    )
    assert logged_out.status_code == 204

    after = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": token}
    )
    assert after.status_code == 401


async def test_login_rate_limit_returns_429(client: AsyncClient) -> None:
    for _ in range(10):
        response = await client.post(
            "/api/v1/auth/login",
            json={"email": "nadie@example.com", "password": "incorrecta"},
        )
        assert response.status_code == 401

    blocked = await client.post(
        "/api/v1/auth/login",
        json={"email": "nadie@example.com", "password": "incorrecta"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "DEMASIADOS_INTENTOS"
    assert "Retry-After" in blocked.headers


async def test_health_and_root_do_not_require_auth(client: AsyncClient) -> None:
    assert (await client.get("/healthz")).status_code == 200
    assert (await client.get("/")).status_code == 200
