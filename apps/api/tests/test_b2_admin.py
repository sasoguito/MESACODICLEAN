from __future__ import annotations

from httpx import AsyncClient

from tests.helpers import (
    auth_headers,
    create_stall,
    register_owner,
    seed_demo,
)


async def test_change_password_rejects_wrong_current(client: AsyncClient) -> None:
    owner = await register_owner(client, email="b2-pwd-wrong@example.com")
    response = await client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": "incorrecta",
            "new_password": "nuevaClave99",
            "refresh_token": owner["refresh_token"],
        },
        headers=auth_headers(owner["access_token"]),
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "CONTRASENA_ACTUAL_INVALIDA"


async def test_change_password_keeps_current_refresh_revokes_others(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="b2-pwd-ok@example.com")
    current_refresh = owner["refresh_token"]

    other_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "b2-pwd-ok@example.com", "password": "secreto123"},
    )
    assert other_login.status_code == 200
    other_refresh = other_login.json()["refresh_token"]
    assert other_refresh != current_refresh

    response = await client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": "secreto123",
            "new_password": "nuevaClave99",
            "refresh_token": current_refresh,
        },
        headers=auth_headers(owner["access_token"]),
    )
    assert response.status_code == 204, response.text

    still_current = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": current_refresh}
    )
    assert still_current.status_code == 200, still_current.text

    revoked_other = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": other_refresh}
    )
    assert revoked_other.status_code == 401

    login_new = await client.post(
        "/api/v1/auth/login",
        json={"email": "b2-pwd-ok@example.com", "password": "nuevaClave99"},
    )
    assert login_new.status_code == 200


async def test_change_password_rejects_short_new_password(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="b2-pwd-short@example.com")
    response = await client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": "secreto123",
            "new_password": "corta",
        },
        headers=auth_headers(owner["access_token"]),
    )
    # App maps request validation failures to 400 (same as register).
    assert response.status_code == 400


async def test_patch_me_email_requires_password_and_rejects_in_use(
    client: AsyncClient,
) -> None:
    await register_owner(client, email="b2-taken@example.com")
    owner = await register_owner(client, email="b2-me@example.com")

    wrong = await client.patch(
        "/api/v1/auth/me",
        json={"email": "nuevo@example.com", "current_password": "incorrecta"},
        headers=auth_headers(owner["access_token"]),
    )
    assert wrong.status_code == 401
    assert wrong.json()["detail"] == "CONTRASENA_ACTUAL_INVALIDA"

    conflict = await client.patch(
        "/api/v1/auth/me",
        json={"email": "b2-taken@example.com", "current_password": "secreto123"},
        headers=auth_headers(owner["access_token"]),
    )
    assert conflict.status_code == 409
    assert conflict.json()["detail"] == "EMAIL_IN_USE"

    ok = await client.patch(
        "/api/v1/auth/me",
        json={"email": "b2-nuevo@example.com", "current_password": "secreto123"},
        headers=auth_headers(owner["access_token"]),
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["user"]["email"] == "b2-nuevo@example.com"

    login = await client.post(
        "/api/v1/auth/login",
        json={"email": "b2-nuevo@example.com", "password": "secreto123"},
    )
    assert login.status_code == 200


async def test_patch_me_owner_only(client: AsyncClient) -> None:
    from tests.helpers import create_employee, login_employee

    owner = await register_owner(
        client, email="b2-solo-dueño@example.com", mode="colaborativo"
    )
    employee = await create_employee(client, owner["access_token"])
    employee_login = await login_employee(client, employee["code"])
    response = await client.patch(
        "/api/v1/auth/me",
        json={"email": "empleado@example.com", "current_password": "secreto123"},
        headers=auth_headers(employee_login["access_token"]),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "SOLO_DUENO"


async def test_inventory_movement_includes_actor_name(client: AsyncClient) -> None:
    owner = await register_owner(
        client, email="b2-actor@example.com", business_name="Tienda Actor"
    )
    token = owner["access_token"]
    demo = await seed_demo(client, token)
    stall = demo["stall"]
    product = next(item for item in demo["products"] if item["name"] == "Papas")

    entry = await client.post(
        "/api/v1/inventory/entries",
        json={
            "stall_id": stall["id"],
            "product_id": product["id"],
            "mode": "unidad",
            "units": 2,
        },
        headers=auth_headers(token),
    )
    assert entry.status_code == 201, entry.text
    movement = entry.json()["movement"]
    assert movement["actor_name"] == "Ramón Orraca"
    assert movement["created_by_user_id"] == owner["user"]["id"]

    listed = await client.get(
        "/api/v1/inventory/movements",
        headers=auth_headers(token),
    )
    assert listed.status_code == 200, listed.text
    items = listed.json()
    assert any(item.get("actor_name") == "Ramón Orraca" for item in items)


async def test_cut_discrepancy_requires_non_empty_reason(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="b2-cut-reason@example.com")
    token = owner["access_token"]
    stall = await create_stall(client, token)
    # Use day session with opening cash so expected is known without sales.
    session_resp = await client.post(
        "/api/v1/day-sessions",
        json={"stall_id": stall["id"], "opening_cash_cents": 10000},
        headers=auth_headers(token),
    )
    assert session_resp.status_code == 201, session_resp.text
    session_id = session_resp.json()["id"]

    missing = await client.post(
        "/api/v1/cash-cuts",
        json={"day_session_id": session_id, "counted_cash_cents": 9000},
        headers=auth_headers(token),
    )
    assert missing.status_code == 422
    assert missing.json()["detail"] == "MOTIVO_REQUERIDO"

    blank = await client.post(
        "/api/v1/cash-cuts",
        json={
            "day_session_id": session_id,
            "counted_cash_cents": 9000,
            "reason": "   ",
        },
        headers=auth_headers(token),
    )
    assert blank.status_code == 422
    assert blank.json()["detail"] == "MOTIVO_REQUERIDO"

    ok = await client.post(
        "/api/v1/cash-cuts",
        json={
            "day_session_id": session_id,
            "counted_cash_cents": 9000,
            "reason": "Faltó un billete",
        },
        headers=auth_headers(token),
    )
    assert ok.status_code == 201, ok.text
    cut = ok.json()
    assert cut["result"] == "faltante"
    assert cut["reason"] == "Faltó un billete"
    assert cut["difference_cents"] == -1000
