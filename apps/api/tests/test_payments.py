from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.main import app
from app.models.payment_intent import PaymentIntent
from app.models.sale import Sale
from app.models.webhook_event import WebhookEvent
from app.services.pey_client import (
    PeyBankAccount,
    PeyQr,
    PeyTransaction,
    get_pey_client,
)
from tests.helpers import (
    OWNER_TEST_PASSWORD,
    add_stock,
    auth_headers,
    create_employee,
    create_stall,
    login_employee,
    open_day_session,
    register_owner,
    seed_demo,
)

TEST_CLABE = "012180015826225713"
WEBHOOK_SECRET_RAW = b"mesa-webhook-secret-32-bytes!!"


class FakePeyClient:
    def __init__(self) -> None:
        self.qr_counter = 0
        self.transactions: dict[str, list[PeyTransaction]] = {}
        self.by_id: dict[str, PeyTransaction] = {}
        self.create_calls: list[dict[str, Any]] = []

    def seed_transaction(
        self,
        transaction_id: str,
        *,
        amount_cents: int,
        status: str = "PAID",
        tracking_key: str | None = None,
        metadata: dict[str, str] | None = None,
    ) -> PeyTransaction:
        tracking = (
            tracking_key if tracking_key is not None else f"TRACK-{transaction_id}"
        )
        payload = {
            "id": transaction_id,
            "status": status,
            "amount": amount_cents / 100,
            "trackingKey": tracking,
            "metadata": metadata or {},
        }
        tx = PeyTransaction(
            id=transaction_id,
            status=status,
            amount_cents=amount_cents,
            date_paid=int(time.time()),
            description=None,
            payload=payload,
            tracking_key=str(tracking) if tracking is not None else None,
        )
        self.by_id[transaction_id] = tx
        return tx

    async def create_codi_qr(
        self,
        *,
        api_key: str,
        amount_cents: int,
        concept: str,
        num_ref: str,
        expiration_seconds: int,
        bank_account_id: str | None = None,
        metadata: dict[str, str] | None = None,
        generate_image: bool = False,
    ) -> PeyQr:
        self.qr_counter += 1
        qr_id = f"qr_{self.qr_counter}"
        self.create_calls.append(
            {
                "api_key": api_key,
                "amount_cents": amount_cents,
                "concept": concept,
                "num_ref": num_ref,
                "expiration_seconds": expiration_seconds,
                "bank_account_id": bank_account_id,
                "metadata": metadata,
                "generate_image": generate_image,
            }
        )
        return PeyQr(
            id=qr_id,
            qr_string=f"qr-string-{qr_id}",
            qr_image_base64=(
                base64.b64encode(f"image-{qr_id}".encode()).decode()
                if generate_image
                else None
            ),
        )

    async def register_bank_account(
        self,
        *,
        api_key: str,
        alias: str,
        name: str,
        clabe: str,
        entity: str,
        tax_id: str | None = None,
    ) -> PeyBankAccount:
        return PeyBankAccount(
            id="bank_account_test",
            codi_status="ACTIVE",
            error_message=None,
        )

    async def get_bank_account(
        self,
        *,
        api_key: str,
        bank_account_id: str,
    ) -> PeyBankAccount:
        return PeyBankAccount(
            id=bank_account_id,
            codi_status="ACTIVE",
            error_message=None,
        )

    async def list_codi_qr_transactions(
        self,
        *,
        api_key: str,
        qr_id: str,
    ) -> list[PeyTransaction]:
        return self.transactions.get(qr_id, [])

    async def get_transaction(
        self,
        *,
        api_key: str,
        transaction_id: str,
    ) -> PeyTransaction:
        existing = self.by_id.get(transaction_id)
        if existing is not None:
            return existing
        # Happy-path default: PAID for the amount of the last QR create.
        amount_cents = (
            self.create_calls[-1]["amount_cents"] if self.create_calls else 1
        )
        return self.seed_transaction(transaction_id, amount_cents=amount_cents)


@pytest.fixture
def fake_pey() -> Iterator[FakePeyClient]:
    fake = FakePeyClient()
    app.dependency_overrides[get_pey_client] = lambda: fake
    yield fake
    app.dependency_overrides.pop(get_pey_client, None)


def _webhook_secret() -> str:
    return "whsec_" + base64.b64encode(WEBHOOK_SECRET_RAW).decode()


def _sign_webhook(
    payload: dict[str, Any],
    *,
    webhook_id: str,
    secret: bytes = WEBHOOK_SECRET_RAW,
    timestamp: int | None = None,
) -> tuple[dict[str, str], bytes]:
    body = json.dumps(payload, separators=(",", ":")).encode()
    ts = str(timestamp if timestamp is not None else int(time.time()))
    signed = f"{webhook_id}.{ts}.".encode() + body
    signature = base64.b64encode(
        hmac.new(secret, signed, hashlib.sha256).digest()
    ).decode()
    return (
        {
            "webhook-id": webhook_id,
            "webhook-timestamp": ts,
            "webhook-signature": f"v1,{signature}",
        },
        body,
    )


def _codi_payment_payload(
    intent: dict[str, Any],
    *,
    transaction_id: str,
    amount: float = 0.0,
    api_key_id: str = "pey_api_key_test",
) -> dict[str, Any]:
    return {
        "type": "codi.qr.payment_received",
        "amount": amount,
        "apiKeyId": api_key_id,
        "codiQrId": intent["provider_qr_id"],
        "concept": "Cobro MESA",
        "datePaid": int(time.time()),
        "metadata": {"folio": "test"},
        "numRef": intent["num_ref"],
        "transactionId": transaction_id,
    }


async def _send_webhook(
    client: AsyncClient,
    webhook_token: str,
    payload: dict[str, Any],
    *,
    webhook_id: str,
    secret: bytes = WEBHOOK_SECRET_RAW,
) -> Any:
    headers, body = _sign_webhook(payload, webhook_id=webhook_id, secret=secret)
    return await client.post(
        f"/api/webhooks/pey/{webhook_token}",
        content=body,
        headers=headers,
    )


async def _webhook_token(client: AsyncClient, owner_token: str) -> str:
    response = await client.get(
        "/api/v1/integrations/pey",
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 200, response.text
    url = response.json()["webhook_url"]
    return url.rsplit("/", 1)[-1]


async def _configure_pey(
    client: AsyncClient,
    owner_token: str,
    *,
    link: bool = True,
) -> tuple[str, dict[str, Any]]:
    token = await _webhook_token(client, owner_token)
    response = await client.put(
        "/api/v1/integrations/pey/api-key",
        json={"api_key": "pey_live_test_key_1234567890", "current_password": OWNER_TEST_PASSWORD},
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 200, response.text
    response = await client.post(
        "/api/v1/integrations/pey/bank-account",
        json={
            "alias": "Cuenta MESA",
            "name": "Ramón Orraca Lascurain",
            "clabe": TEST_CLABE,
            "entity": "PERSON",
            "current_password": OWNER_TEST_PASSWORD,
        },
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 200, response.text
    response = await client.put(
        "/api/v1/integrations/pey/webhook-secret",
        json={"webhook_secret": _webhook_secret(), "current_password": OWNER_TEST_PASSWORD},
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 200, response.text
    verification_intent: dict[str, Any] = {}
    if link:
        response = await client.post(
            "/api/v1/integrations/pey/test-001",
            headers=auth_headers(owner_token),
        )
        assert response.status_code in (200, 201), response.text
        verification_intent = response.json()
        webhook_response = await _send_webhook(
            client,
            token,
            _codi_payment_payload(
                verification_intent,
                transaction_id="tx_verification",
                amount=0.01,
            ),
            webhook_id="wh_verification",
        )
        assert webhook_response.status_code == 202, webhook_response.text
        assert webhook_response.json()["status"] == "processed"
    return token, verification_intent


async def _sales_scenario(
    client: AsyncClient,
    owner_token: str,
    *,
    stock_units: int = 15,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    demo = await seed_demo(client, owner_token)
    stall = demo["stall"]
    products = {product["name"]: product for product in demo["products"]}
    for product in products.values():
        await add_stock(
            client,
            owner_token,
            stall["id"],
            product["id"],
            stock_units,
        )
    session = await open_day_session(client, owner_token, stall["id"])
    return stall, products, session


async def _create_codi_sale(
    client: AsyncClient,
    token: str,
    stall: dict[str, Any],
    session: dict[str, Any],
    products: dict[str, Any],
    *,
    key: str | None = None,
) -> dict[str, Any]:
    payload = {
        "stall_id": stall["id"],
        "day_session_id": session["id"],
        "items": [
            {"product_id": products["Papas"]["id"], "quantity": 5},
            {"product_id": products["Chicharrones"]["id"], "quantity": 3},
        ],
        "idempotency_key": key or str(uuid.uuid4()),
    }
    response = await client.post(
        "/api/v1/payments/codi-intents",
        json=payload,
        headers=auth_headers(token),
    )
    assert response.status_code in (200, 201), response.text
    return response.json()


async def _get_intent(
    client: AsyncClient,
    token: str,
    intent_id: str,
) -> dict[str, Any]:
    response = await client.get(
        f"/api/v1/payments/intents/{intent_id}",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    return response.json()


async def _stock_quantity(
    client: AsyncClient,
    token: str,
    stall_id: str,
    product_id: str,
) -> int:
    response = await client.get(
        f"/api/v1/stock?stall_id={stall_id}&product_id={product_id}",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    rows = response.json()
    assert len(rows) == 1
    return int(rows[0]["quantity"])


async def _count_rows(
    session_factory: async_sessionmaker[AsyncSession],
    model: Any,
    **filters: Any,
) -> int:
    async with session_factory() as session:
        query = select(func.count(model.id))
        for name, value in filters.items():
            query = query.where(getattr(model, name) == value)
        return int(await session.scalar(query) or 0)


async def test_clabe_validation_masks_and_onboarding_states(
    client: AsyncClient,
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-onboarding@example.com")
    token = owner["access_token"]

    response = await client.get(
        "/api/v1/businesses/me/onboarding-status",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    status = response.json()
    assert status["state"] == "sin_conectar"
    assert status["pey"]["api_key_configured"] is False
    assert status["pey"]["webhook_url"].endswith(
        f"/api/webhooks/pey/{await _webhook_token(client, token)}"
    )
    assert status["verification_intent"] is None

    response = await client.post(
        "/api/v1/integrations/pey/bank-account",
        json={
            "alias": "Cuenta MESA",
            "name": "Ramón Orraca Lascurain",
            "clabe": TEST_CLABE,
            "entity": "PERSON",
            "current_password": OWNER_TEST_PASSWORD,
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "PEY_API_KEY_REQUERIDA"

    api_key = "pey_live_secret_abcdef1234567890"
    response = await client.put(
        "/api/v1/integrations/pey/api-key",
        json={"api_key": api_key, "current_password": OWNER_TEST_PASSWORD},
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["api_key_configured"] is True
    assert body["api_key_masked"].endswith(api_key[-4:])
    assert api_key not in body["api_key_masked"]

    bad_clabe = TEST_CLABE[:-1] + "0"
    response = await client.post(
        "/api/v1/integrations/pey/bank-account",
        json={
            "alias": "Cuenta MESA",
            "name": "Ramón Orraca Lascurain",
            "clabe": bad_clabe,
            "entity": "PERSON",
            "current_password": OWNER_TEST_PASSWORD,
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 422

    response = await client.get(
        "/api/v1/businesses/me/onboarding-status",
        headers=auth_headers(token),
    )
    assert response.json()["state"] == "key_guardada"

    response = await client.post(
        "/api/v1/integrations/pey/bank-account",
        json={
            "alias": "Cuenta MESA",
            "name": "Ramón Orraca Lascurain",
            "clabe": TEST_CLABE,
            "entity": "PERSON",
            "current_password": OWNER_TEST_PASSWORD,
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["codi_status"] == "ACTIVE"
    assert body["clabe_masked"].endswith(TEST_CLABE[-4:])
    assert TEST_CLABE not in json.dumps(body)

    response = await client.get(
        "/api/v1/businesses/me/onboarding-status",
        headers=auth_headers(token),
    )
    status = response.json()
    assert status["state"] == "clabe_activa"
    assert status["pey"]["clabe_configured"] is True
    assert status["next_step"] == "webhook"

    response = await client.get(
        "/api/v1/integrations/pey",
        headers=auth_headers(token),
    )
    assert response.status_code == 200, response.text
    assert response.json()["api_key_configured"] is True


async def test_pey_integration_is_owner_only(client: AsyncClient) -> None:
    owner = await register_owner(client, email="pey-owner-only@example.com")
    employee = await create_employee(client, owner["access_token"])
    employee_token = (await login_employee(client, employee["code"]))["access_token"]

    for method, path, json_payload in [
        ("get", "/api/v1/integrations/pey", None),
        ("post", "/api/v1/integrations/pey/test-001", None),
        (
            "put",
            "/api/v1/integrations/pey/api-key",
            {
                "api_key": "pey_live_secret_abcdef1234567890",
                "current_password": OWNER_TEST_PASSWORD,
            },
        ),
        (
            "put",
            "/api/v1/integrations/pey/webhook-secret",
            {"webhook_secret": _webhook_secret(), "current_password": OWNER_TEST_PASSWORD},
        ),
        (
            "post",
            "/api/v1/integrations/pey/bank-account",
            {
                "alias": "Cuenta MESA",
                "name": "Ramón Orraca Lascurain",
                "clabe": TEST_CLABE,
                "entity": "PERSON",
                "current_password": OWNER_TEST_PASSWORD,
            },
        ),
        ("post", "/api/v1/integrations/pey/bank-account/refresh", None),
        ("delete", "/api/v1/integrations/pey", None),
    ]:
        response = await client.request(
            method,
            path,
            json=json_payload,
            headers=auth_headers(employee_token),
        )
        assert response.status_code == 403, response.text

    response = await client.get(
        "/api/v1/businesses/me/onboarding-status",
        headers=auth_headers(owner["access_token"]),
    )
    assert response.status_code == 200, response.text


async def test_pey_credential_writes_require_current_password(
    client: AsyncClient,
    caplog: pytest.LogCaptureFixture,
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-reauth@example.com")
    token = owner["access_token"]
    headers = auth_headers(token)

    writes: list[tuple[str, str, dict[str, Any]]] = [
        (
            "PUT",
            "/api/v1/integrations/pey/api-key",
            {
                "api_key": "pey_live_secret_abcdef1234567890",
                "current_password": "wrong-password",
            },
        ),
        (
            "PUT",
            "/api/v1/integrations/pey/webhook-secret",
            {
                "webhook_secret": _webhook_secret(),
                "current_password": "wrong-password",
            },
        ),
        (
            "POST",
            "/api/v1/integrations/pey/bank-account",
            {
                "alias": "Cuenta MESA",
                "name": "Ramón Orraca Lascurain",
                "clabe": TEST_CLABE,
                "entity": "PERSON",
                "current_password": "wrong-password",
            },
        ),
    ]
    for method, path, payload in writes:
        if method == "PUT":
            wrong = await client.put(path, json=payload, headers=headers)
        else:
            wrong = await client.post(path, json=payload, headers=headers)
        assert wrong.status_code == 401, wrong.text
        assert wrong.json()["detail"] == "INVALID_CREDENTIALS"

    secrets = (
        "pey_live_secret_abcdef1234567890",
        _webhook_secret(),
        OWNER_TEST_PASSWORD,
        TEST_CLABE,
    )
    expected_fields = ("api_key", "webhook_secret", "clabe")
    with caplog.at_level("INFO", logger="mesa.pey"):
        ok_key = await client.put(
            "/api/v1/integrations/pey/api-key",
            json={
                "api_key": "pey_live_secret_abcdef1234567890",
                "current_password": OWNER_TEST_PASSWORD,
            },
            headers=headers,
        )
        ok_webhook = await client.put(
            "/api/v1/integrations/pey/webhook-secret",
            json={
                "webhook_secret": _webhook_secret(),
                "current_password": OWNER_TEST_PASSWORD,
            },
            headers=headers,
        )
        ok_clabe = await client.post(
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
    assert ok_key.status_code == 200, ok_key.text
    assert ok_webhook.status_code == 200, ok_webhook.text
    assert ok_clabe.status_code == 200, ok_clabe.text
    for field in expected_fields:
        assert any(
            "pey_integration_change" in r.message and f"field={field}" in r.message
            for r in caplog.records
        ), field
    for secret in secrets:
        assert all(secret not in r.message for r in caplog.records)


async def test_verification_001_webhook_marks_linked_and_duplicate_is_idempotent(
    client: AsyncClient,
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-verify@example.com")
    token = owner["access_token"]
    webhook_token, _ = await _configure_pey(client, token, link=False)

    response = await client.post(
        "/api/v1/integrations/pey/test-001",
        headers=auth_headers(token),
    )
    assert response.status_code in (200, 201), response.text
    intent = response.json()
    assert intent["amount_cents"] == 1
    assert intent["purpose"] == "verification"
    assert intent["qr_string"]
    assert intent["qr_image_base64"]

    response = await client.get(
        "/api/v1/businesses/me/onboarding-status",
        headers=auth_headers(token),
    )
    assert response.json()["state"] == "webhook_configurado"

    payload = _codi_payment_payload(
        intent,
        transaction_id="tx_verify_1",
        amount=0.01,
    )
    response = await _send_webhook(
        client,
        webhook_token,
        payload,
        webhook_id="wh_verify_1",
    )
    assert response.status_code == 202, response.text
    assert response.json()["status"] == "processed"

    linked_intent = await _get_intent(client, token, intent["id"])
    assert linked_intent["status"] == "paid"
    assert linked_intent["verified_via"] == "webhook"
    assert linked_intent["provider_transaction_id"] == "tx_verify_1"

    response = await client.get(
        "/api/v1/businesses/me/onboarding-status",
        headers=auth_headers(token),
    )
    status = response.json()
    assert status["state"] == "vinculado"
    assert status["pey"]["linked"] is True
    assert status["pey"]["test_paid_at"] is not None

    duplicate = await _send_webhook(
        client,
        webhook_token,
        payload,
        webhook_id="wh_verify_1",
    )
    assert duplicate.status_code == 202
    assert duplicate.json()["status"] == "duplicate"

    same_tx_new_webhook = await _send_webhook(
        client,
        webhook_token,
        payload,
        webhook_id="wh_verify_2",
    )
    assert same_tx_new_webhook.status_code == 202
    assert same_tx_new_webhook.json()["status"] == "duplicate"

    response = await _get_intent(client, token, intent["id"])
    assert response["status"] == "paid"
    assert response["provider_transaction_id"] == "tx_verify_1"


async def test_codi_sale_webhook_pays_once_and_duplicate_webhook_keeps_sale(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-sale@example.com")
    token = owner["access_token"]
    webhook_token, _ = await _configure_pey(client, token)
    stall, products, session = await _sales_scenario(client, token)

    response = await _create_codi_sale(client, token, stall, session, products)
    sale = response["sale"]
    intent = response["intent"]
    assert sale["status"] == "pending"
    assert sale["payment_method"] == "codi"
    assert sale["total_cents"] == 31500
    assert sale["amount_received_cents"] == 31500
    assert sale["change_cents"] == 0
    assert intent["status"] == "awaiting"
    assert intent["amount_cents"] == 31500
    assert intent["sale_status"] == "pending"
    papas_id = products["Papas"]["id"]
    assert await _stock_quantity(client, token, stall["id"], papas_id) == 15

    payment_payload = _codi_payment_payload(
        intent,
        transaction_id="tx_sale_1",
        amount=315.0,
    )
    response = await _send_webhook(
        client,
        webhook_token,
        payment_payload,
        webhook_id="wh_sale_1",
    )
    assert response.status_code == 202, response.text
    assert response.json()["status"] == "processed"

    paid_sale = await client.get(
        f"/api/v1/sales/{sale['id']}",
        headers=auth_headers(token),
    )
    assert paid_sale.status_code == 200, paid_sale.text
    assert paid_sale.json()["status"] == "paid"

    paid_intent = await _get_intent(client, token, intent["id"])
    assert paid_intent["status"] == "paid"
    assert paid_intent["sale_status"] == "paid"
    assert paid_intent["verified_via"] == "webhook"
    assert paid_intent["tracking_key"] == "TRACK-tx_sale_1"
    assert fake_pey.create_calls
    last_create = fake_pey.create_calls[-1]
    assert 360 <= last_create["expiration_seconds"] <= 600
    assert last_create["metadata"]["sale_id"] == sale["id"]
    assert last_create["metadata"]["folio"] == sale["folio"]

    assert await _stock_quantity(client, token, stall["id"], papas_id) == 10
    assert await _stock_quantity(
        client,
        token,
        stall["id"],
        products["Chicharrones"]["id"],
    ) == 12

    for webhook_id in ["wh_sale_1", "wh_sale_2"]:
        duplicate = await _send_webhook(
            client,
            webhook_token,
            payment_payload,
            webhook_id=webhook_id,
        )
        assert duplicate.status_code == 202
        assert duplicate.json()["status"] == "duplicate"

    assert await _stock_quantity(client, token, stall["id"], papas_id) == 10
    assert await _count_rows(
        session_factory,
        Sale,
        business_id=uuid.UUID(sale["business_id"]),
    ) == 1
    assert await _count_rows(
        session_factory,
        WebhookEvent,
        business_id=uuid.UUID(sale["business_id"]),
    ) == 2


async def test_second_distinct_codi_payment_marks_por_conciliar(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-second-payment@example.com")
    token = owner["access_token"]
    webhook_token, _ = await _configure_pey(client, token)
    stall, products, session = await _sales_scenario(client, token)
    response = await _create_codi_sale(client, token, stall, session, products)
    sale = response["sale"]
    intent = response["intent"]

    first = await _send_webhook(
        client,
        webhook_token,
        _codi_payment_payload(intent, transaction_id="tx_sale_first", amount=315.0),
        webhook_id="wh_first",
    )
    assert first.json()["status"] == "processed"

    second_payload = _codi_payment_payload(
        intent,
        transaction_id="tx_sale_second",
        amount=315.0,
    )
    second = await _send_webhook(
        client,
        webhook_token,
        second_payload,
        webhook_id="wh_second",
    )
    assert second.status_code == 202, second.text
    assert second.json()["status"] == "por_conciliar"

    current = await _get_intent(client, token, intent["id"])
    assert current["status"] == "por_conciliar"
    assert current["sale_status"] == "por_conciliar"
    assert current["provider_transaction_id"] == "tx_sale_first"

    sale_response = await client.get(
        f"/api/v1/sales/{sale['id']}",
        headers=auth_headers(token),
    )
    assert sale_response.status_code == 200, sale_response.text
    assert sale_response.json()["status"] == "por_conciliar"
    assert await _stock_quantity(
        client,
        token,
        stall["id"],
        products["Papas"]["id"],
    ) == 10
    assert await _count_rows(
        session_factory,
        WebhookEvent,
        business_id=uuid.UUID(sale["business_id"]),
    ) == 3


async def test_amount_mismatch_and_unknown_qr_are_safe(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-mismatch@example.com")
    token = owner["access_token"]
    webhook_token, _ = await _configure_pey(client, token)
    stall, products, session = await _sales_scenario(client, token)
    response = await _create_codi_sale(client, token, stall, session, products)
    sale = response["sale"]
    intent = response["intent"]

    mismatch_payload = _codi_payment_payload(
        intent,
        transaction_id="tx_mismatch",
        amount=1.0,
    )
    fake_pey.seed_transaction("tx_mismatch", amount_cents=100)
    mismatch = await _send_webhook(
        client,
        webhook_token,
        mismatch_payload,
        webhook_id="wh_mismatch",
    )
    assert mismatch.status_code == 202
    assert mismatch.json()["status"] == "mismatch"

    current = await _get_intent(client, token, intent["id"])
    assert current["status"] == "mismatch"
    assert current["sale_status"] == "por_conciliar"
    assert await _stock_quantity(
        client,
        token,
        stall["id"],
        products["Papas"]["id"],
    ) == 15

    unknown_payload = _codi_payment_payload(
        intent,
        transaction_id="tx_orphan",
        amount=315.0,
    )
    unknown_payload["codiQrId"] = "qr_desconocido"
    unknown = await _send_webhook(
        client,
        webhook_token,
        unknown_payload,
        webhook_id="wh_orphan",
    )
    assert unknown.status_code == 202
    assert unknown.json()["status"] == "orphan"

    events = await _count_rows(
        session_factory,
        WebhookEvent,
        business_id=uuid.UUID(sale["business_id"]),
    )
    assert events == 3


async def test_webhook_rejects_bad_signature_unknown_token_and_wrong_key(
    client: AsyncClient,
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-security@example.com")
    token = owner["access_token"]
    webhook_token, _ = await _configure_pey(client, token)

    response = await client.post(
        f"/api/webhooks/pey/{webhook_token}",
        json={},
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "FIRMA_INVALIDA"

    bad = await client.post(
        "/api/webhooks/pey/token_inexistente",
        json={"type": "codi.qr.payment_received"},
    )
    assert bad.status_code == 404

    verification = await client.post(
        "/api/v1/integrations/pey/test-001",
        headers=auth_headers(token),
    )
    verification_intent = verification.json()
    payload = _codi_payment_payload(
        verification_intent,
        transaction_id="tx_wrong_key",
        amount=0.01,
    )
    headers, body = _sign_webhook(payload, webhook_id="wh_invalid_signature")
    headers["webhook-signature"] = "v1,not-a-real-signature"
    invalid = await client.post(
        f"/api/webhooks/pey/{webhook_token}",
        content=body,
        headers=headers,
    )
    assert invalid.status_code == 401

    wrong_key = await _send_webhook(
        client,
        webhook_token,
        {**payload, "apiKeyId": "otra_api_key"},
        webhook_id="wh_wrong_key",
    )
    assert wrong_key.status_code == 401
    assert wrong_key.json()["detail"] == "API_KEY_NO_COINCIDE"

    linked = await client.get(
        "/api/v1/integrations/pey",
        headers=auth_headers(token),
    )
    assert linked.json()["linked"] is True
    assert linked.json()["pey_api_key_id"] == "pey_api_key_test"


async def test_verified_poll_marks_paid_and_deduplicates_webhook(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-poll@example.com")
    token = owner["access_token"]
    webhook_token, _ = await _configure_pey(client, token)
    stall, products, session = await _sales_scenario(client, token)
    response = await _create_codi_sale(client, token, stall, session, products)
    sale = response["sale"]
    intent = response["intent"]

    fake_pey.transactions[intent["provider_qr_id"]] = [
        PeyTransaction(
            id="tx_poll",
            status="PAID",
            amount_cents=31500,
            date_paid=int(time.time()),
            description="Pago CoDi",
            payload={"id": "tx_poll", "status": "PAID", "amount": 315.0},
        )
    ]

    current = await _get_intent(client, token, intent["id"])
    assert current["status"] == "paid"
    assert current["verified_via"] == "poll"
    assert current["sale_status"] == "paid"
    papas_id = products["Papas"]["id"]
    assert await _stock_quantity(client, token, stall["id"], papas_id) == 10

    webhook = await _send_webhook(
        client,
        webhook_token,
        _codi_payment_payload(intent, transaction_id="tx_poll", amount=315.0),
        webhook_id="wh_after_poll",
    )
    assert webhook.status_code == 202
    assert webhook.json()["status"] == "duplicate"
    assert await _stock_quantity(client, token, stall["id"], papas_id) == 10
    assert await _count_rows(
        session_factory,
        WebhookEvent,
        business_id=uuid.UUID(sale["business_id"]),
    ) == 2


async def test_expired_poll_marks_sale_por_conciliar(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-expired@example.com")
    token = owner["access_token"]
    await _configure_pey(client, token)
    stall, products, session = await _sales_scenario(client, token)
    response = await _create_codi_sale(client, token, stall, session, products)
    intent = response["intent"]

    async with session_factory() as db:
        row = await db.get(PaymentIntent, uuid.UUID(intent["id"]))
        assert row is not None
        row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        row.last_checked_at = datetime.now(UTC) - timedelta(seconds=10)
        await db.commit()

    current = await _get_intent(client, token, intent["id"])
    assert current["status"] == "expired"
    assert current["sale_status"] == "por_conciliar"


async def test_codi_sale_requires_link_and_respects_employee_scope(
    client: AsyncClient,
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-not-linked@example.com")
    owner_token = owner["access_token"]
    stall, products, session = await _sales_scenario(client, owner_token)
    await client.put(
        "/api/v1/integrations/pey/api-key",
        json={
                "api_key": "pey_live_secret_abcdef1234567890",
                "current_password": OWNER_TEST_PASSWORD,
            },
        headers=auth_headers(owner_token),
    )

    payload = {
        "stall_id": stall["id"],
        "day_session_id": session["id"],
        "items": [{"product_id": products["Papas"]["id"], "quantity": 1}],
        "idempotency_key": str(uuid.uuid4()),
    }
    response = await client.post(
        "/api/v1/payments/codi-intents",
        json=payload,
        headers=auth_headers(owner_token),
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "PEY_NO_VINCULADO"

    await _configure_pey(client, owner_token)
    employee = await create_employee(
        client,
        owner_token,
        default_stall_id=stall["id"],
    )
    employee_token = (await login_employee(client, employee["code"]))["access_token"]
    response = await _create_codi_sale(
        client,
        employee_token,
        stall,
        session,
        products,
    )
    sale = response["sale"]
    assert sale["employee_id"] == employee["id"]

    other_stall = await create_stall(client, owner_token, name="Otro puesto")
    response = await client.post(
        "/api/v1/payments/codi-intents",
        json={
            "stall_id": other_stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": products["Papas"]["id"], "quantity": 1}],
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=auth_headers(employee_token),
    )
    assert response.status_code == 404

    response = await client.get(
        f"/api/v1/payments/intents/{uuid.uuid4()}",
        headers=auth_headers(employee_token),
    )
    assert response.status_code == 404


async def test_cash_and_codi_idempotency_keys_do_not_collide(
    client: AsyncClient,
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-idempotency@example.com")
    token = owner["access_token"]
    await _configure_pey(client, token)
    stall, products, session = await _sales_scenario(client, token)
    key = "shared-idempotency-key-123456"

    cash_payload = {
        "stall_id": stall["id"],
        "day_session_id": session["id"],
        "items": [{"product_id": products["Papas"]["id"], "quantity": 1}],
        "amount_received_cents": 4500,
        "idempotency_key": key,
    }
    cash = await client.post(
        "/api/v1/sales",
        json=cash_payload,
        headers=auth_headers(token),
    )
    assert cash.status_code == 201, cash.text

    codi_payload = {
        "stall_id": stall["id"],
        "day_session_id": session["id"],
        "items": [{"product_id": products["Chicharrones"]["id"], "quantity": 1}],
        "idempotency_key": key,
    }
    codi = await client.post(
        "/api/v1/payments/codi-intents",
        json=codi_payload,
        headers=auth_headers(token),
    )
    assert codi.status_code == 409
    assert codi.json()["detail"] == "IDEMPOTENCIA_CONFLICTO"

    cash_replay = await client.post(
        "/api/v1/sales",
        json=cash_payload,
        headers=auth_headers(token),
    )
    assert cash_replay.status_code == 200
    assert cash_replay.json()["id"] == cash.json()["id"]


def test_clamp_qr_expiration_bounds() -> None:
    from app.services.payments import clamp_qr_expiration

    assert clamp_qr_expiration(0) == 360
    assert clamp_qr_expiration(-1) == 360
    assert clamp_qr_expiration(None) == 360
    assert clamp_qr_expiration(120) == 360
    assert clamp_qr_expiration(360) == 360
    assert clamp_qr_expiration(480) == 480
    assert clamp_qr_expiration(600) == 600
    assert clamp_qr_expiration(900) == 600


async def test_codi_pn_payment_received_settles_with_tracking_key(
    client: AsyncClient,
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-pn@example.com")
    token = owner["access_token"]
    webhook_token, _ = await _configure_pey(client, token)
    stall, products, session = await _sales_scenario(client, token)
    response = await _create_codi_sale(client, token, stall, session, products)
    intent = response["intent"]

    payload = _codi_payment_payload(
        intent,
        transaction_id="tx_pn_1",
        amount=315.0,
    )
    payload["type"] = "codi.pn.payment_received"
    fake_pey.seed_transaction(
        "tx_pn_1",
        amount_cents=31500,
        tracking_key="BANXICO-PN-1",
        metadata={"sale_id": response["sale"]["id"]},
    )
    result = await _send_webhook(
        client,
        webhook_token,
        payload,
        webhook_id="wh_pn_1",
    )
    assert result.status_code == 202, result.text
    assert result.json()["status"] == "processed"

    paid = await _get_intent(client, token, intent["id"])
    assert paid["status"] == "paid"
    assert paid["tracking_key"] == "BANXICO-PN-1"


async def test_webhook_ignores_non_paid_confirmed_transaction(
    client: AsyncClient,
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-not-paid@example.com")
    token = owner["access_token"]
    webhook_token, _ = await _configure_pey(client, token)
    stall, products, session = await _sales_scenario(client, token)
    response = await _create_codi_sale(client, token, stall, session, products)
    intent = response["intent"]

    fake_pey.seed_transaction(
        "tx_pending_status",
        amount_cents=31500,
        status="PENDING",
    )
    result = await _send_webhook(
        client,
        webhook_token,
        _codi_payment_payload(
            intent,
            transaction_id="tx_pending_status",
            amount=315.0,
        ),
        webhook_id="wh_not_paid",
    )
    assert result.status_code == 202, result.text
    assert result.json()["status"] == "ignored"

    current = await _get_intent(client, token, intent["id"])
    assert current["status"] == "awaiting"
    assert current["sale_status"] == "pending"
    assert current["provider_transaction_id"] is None


async def test_codi_intent_blocked_when_clabe_pending(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    fake_pey: FakePeyClient,
) -> None:
    owner = await register_owner(client, email="pey-pending@example.com")
    token = owner["access_token"]
    await _configure_pey(client, token)

    from app.models.pey_integration import PeyIntegration

    async with session_factory() as db:
        integration = await db.scalar(select(PeyIntegration))
        assert integration is not None
        integration.codi_status = "PENDING"
        await db.commit()

    stall, products, session = await _sales_scenario(client, token)
    response = await client.post(
        "/api/v1/payments/codi-intents",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": products["Papas"]["id"], "quantity": 1}],
            "idempotency_key": "blocked-pending-clabe-key-1",
        },
        headers=auth_headers(token),
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "CLABE_NO_ACTIVA"
