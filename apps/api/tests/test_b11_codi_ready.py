from __future__ import annotations

from collections.abc import Iterator

import pytest
from httpx import AsyncClient

from app.main import app
from app.services.pey_client import get_pey_client
from tests.helpers import (
    OWNER_TEST_PASSWORD,
    auth_headers,
    create_employee,
    login_employee,
    register_owner,
)
from tests.test_payments import FakePeyClient, _configure_pey, _webhook_secret


@pytest.fixture
def fake_pey() -> Iterator[FakePeyClient]:
    fake = FakePeyClient()
    app.dependency_overrides[get_pey_client] = lambda: fake
    yield fake
    app.dependency_overrides.pop(get_pey_client, None)


async def test_employee_codi_ready_false_when_pey_not_connected(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="b11-not-ready@example.com")
    assert owner["business"]["codi_ready"] is False
    assert owner["business"]["pey_status"] == "disconnected"

    employee = await create_employee(client, owner["access_token"], nickname="B11a")
    login = await login_employee(client, employee["code"])
    assert login["user"]["role"] == "employee"
    assert login["business"]["codi_ready"] is False
    assert login["business"]["pey_status"] == "disconnected"

    me = await client.get(
        "/api/v1/auth/me",
        headers=auth_headers(login["access_token"]),
    )
    assert me.status_code == 200, me.text
    body = me.json()
    assert body["business"]["codi_ready"] is False
    assert body["business"]["pey_status"] == "disconnected"


async def test_pey_status_disconnected_when_key_and_webhook_without_clabe(
    client: AsyncClient,
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="b11-no-clabe@example.com")
    token = owner["access_token"]
    headers = auth_headers(token)

    status_resp = await client.get(
        "/api/v1/integrations/pey",
        headers=headers,
    )
    assert status_resp.status_code == 200, status_resp.text

    api_key = await client.put(
        "/api/v1/integrations/pey/api-key",
        json={"api_key": "pey_live_test_key_no_clabe", "current_password": OWNER_TEST_PASSWORD},
        headers=headers,
    )
    assert api_key.status_code == 200, api_key.text

    webhook = await client.put(
        "/api/v1/integrations/pey/webhook-secret",
        json={"webhook_secret": _webhook_secret(), "current_password": OWNER_TEST_PASSWORD},
        headers=headers,
    )
    assert webhook.status_code == 200, webhook.text

    owner_me = await client.get("/api/v1/auth/me", headers=headers)
    assert owner_me.status_code == 200, owner_me.text
    owner_business = owner_me.json()["business"]
    assert owner_business["codi_ready"] is False
    assert owner_business["pey_status"] == "disconnected"

    employee = await create_employee(client, token, nickname="B11noclabe")
    login = await login_employee(client, employee["code"])
    assert login["business"]["codi_ready"] is False
    assert login["business"]["pey_status"] == "disconnected"

    me = await client.get(
        "/api/v1/auth/me",
        headers=auth_headers(login["access_token"]),
    )
    assert me.status_code == 200, me.text
    body = me.json()
    assert body["business"]["codi_ready"] is False
    assert body["business"]["pey_status"] == "disconnected"
    assert "api_key" not in body["business"]
    assert "webhook_secret" not in body["business"]
    assert "clabe" not in body["business"]


async def test_pey_status_pending_clabe_when_bank_account_pending(
    client: AsyncClient,
    fake_pey: FakePeyClient,
    session_factory,
) -> None:
    from sqlalchemy import select

    from app.models.pey_integration import PeyIntegration
    from tests.test_payments import TEST_CLABE

    owner = await register_owner(client, email="b11-pending-clabe@example.com")
    token = owner["access_token"]
    headers = auth_headers(token)

    api_key = await client.put(
        "/api/v1/integrations/pey/api-key",
        json={
            "api_key": "pey_live_test_key_pending_clabe",
            "current_password": OWNER_TEST_PASSWORD,
        },
        headers=headers,
    )
    assert api_key.status_code == 200, api_key.text

    bank = await client.post(
        "/api/v1/integrations/pey/bank-account",
        json={
            "alias": "Cuenta MESA",
            "name": "Ramón Orraca Lascurain",
            "clabe": TEST_CLABE,
            "entity": "PERSON",
            "current_password": OWNER_TEST_PASSWORD,
        },
        headers=headers,
    )
    assert bank.status_code == 200, bank.text

    async with session_factory() as db:
        integration = await db.scalar(select(PeyIntegration))
        assert integration is not None
        assert integration.bank_account_id
        integration.codi_status = "PENDING"
        await db.commit()

    owner_me = await client.get("/api/v1/auth/me", headers=headers)
    assert owner_me.status_code == 200, owner_me.text
    owner_business = owner_me.json()["business"]
    assert owner_business["codi_ready"] is False
    assert owner_business["pey_status"] == "pending_clabe"

    # Webhook secret can still be saved without ACTIVE CLABE.
    webhook = await client.put(
        "/api/v1/integrations/pey/webhook-secret",
        json={"webhook_secret": _webhook_secret(), "current_password": OWNER_TEST_PASSWORD},
        headers=headers,
    )
    assert webhook.status_code == 200, webhook.text

    after_webhook = await client.get("/api/v1/auth/me", headers=headers)
    assert after_webhook.status_code == 200, after_webhook.text
    assert after_webhook.json()["business"]["pey_status"] == "pending_clabe"
    assert after_webhook.json()["business"]["codi_ready"] is False

    employee = await create_employee(client, token, nickname="B11pend")
    login = await login_employee(client, employee["code"])
    assert login["business"]["codi_ready"] is False
    assert login["business"]["pey_status"] == "pending_clabe"


async def test_employee_codi_ready_true_when_pey_ready(
    client: AsyncClient,
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="b11-ready@example.com")
    await _configure_pey(client, owner["access_token"], link=False)

    owner_me = await client.get(
        "/api/v1/auth/me",
        headers=auth_headers(owner["access_token"]),
    )
    assert owner_me.status_code == 200, owner_me.text
    assert owner_me.json()["business"]["codi_ready"] is True
    assert owner_me.json()["business"]["pey_status"] == "ready"

    employee = await create_employee(client, owner["access_token"], nickname="B11b")
    login = await login_employee(client, employee["code"])
    assert login["user"]["role"] == "employee"
    assert login["business"]["codi_ready"] is True
    assert login["business"]["pey_status"] == "ready"

    me = await client.get(
        "/api/v1/auth/me",
        headers=auth_headers(login["access_token"]),
    )
    assert me.status_code == 200, me.text
    body = me.json()
    assert body["business"]["codi_ready"] is True
    assert body["business"]["pey_status"] == "ready"
    # Employee payload never exposes Pey credentials — only readiness flags.
    assert "api_key" not in body["business"]
    assert "webhook_secret" not in body["business"]
    assert "clabe" not in body["business"]


async def test_openapi_business_out_includes_codi_ready_and_pey_status(
    client: AsyncClient,
) -> None:
    response = await client.get("/openapi.json")
    assert response.status_code == 200, response.text
    schemas = response.json()["components"]["schemas"]
    assert "BusinessOut" in schemas
    props = schemas["BusinessOut"]["properties"]
    assert "codi_ready" in props
    assert props["codi_ready"]["type"] == "boolean"
    assert "pey_status" in props
    assert props["pey_status"]["enum"] == [
        "disconnected",
        "pending_clabe",
        "ready",
    ]
