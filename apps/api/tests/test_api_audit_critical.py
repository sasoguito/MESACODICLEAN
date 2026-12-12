from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.sale import Sale
from tests.helpers import (
    add_stock,
    auth_headers,
    create_employee,
    create_product,
    create_stall,
    login_employee,
    open_day_session,
    register_owner,
)


async def test_cors_rejects_evil_origin_and_sets_security_headers(
    client: AsyncClient,
) -> None:
    response = await client.get(
        "/healthz",
        headers={"Origin": "https://evil.example"},
    )
    assert response.status_code == 200, response.text
    assert response.headers.get("access-control-allow-origin") != "https://evil.example"
    assert response.headers.get("access-control-allow-origin") is None
    assert response.headers.get("x-content-type-options") == "nosniff"
    assert response.headers.get("x-frame-options") == "DENY"
    assert (
        response.headers.get("referrer-policy")
        == "strict-origin-when-cross-origin"
    )

    options = await client.options(
        "/healthz",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert options.headers.get("access-control-allow-origin") != "https://evil.example"


async def test_employee_cannot_close_day_session(client: AsyncClient) -> None:
    owner = await register_owner(client, email="audit-close-owner@example.com")
    token = owner["access_token"]
    stall = await create_stall(client, token, name="Puesto Cierre")
    session = await open_day_session(client, token, stall["id"])

    employee = await create_employee(
        client,
        token,
        nickname="Cierra",
        default_stall_id=stall["id"],
        can_sell=True,
    )
    login = await login_employee(client, employee["code"])

    response = await client.post(
        f"/api/v1/day-sessions/{session['id']}/close",
        headers=auth_headers(login["access_token"]),
    )
    assert response.status_code == 403, response.text
    assert response.json()["detail"] == "SOLO_DUENO"

    still_open = await client.get(
        f"/api/v1/day-sessions/current?stall_id={stall['id']}",
        headers=auth_headers(token),
    )
    assert still_open.status_code == 200
    assert [row["id"] for row in still_open.json()] == [session["id"]]


async def test_cash_cut_preview_includes_opening_cash(
    client: AsyncClient,
) -> None:
    """Fondo $100 + venta cash $60 → expected_cash_cents == 16000."""
    owner = await register_owner(client, email="audit-preview-160@example.com")
    token = owner["access_token"]
    stall = await create_stall(client, token, name="Puesto Preview")
    product = await create_product(
        client,
        token,
        name="Producto 60",
        price_cents=6000,
    )
    await add_stock(client, token, stall["id"], product["id"], 5)
    session = await open_day_session(
        client,
        token,
        stall["id"],
        opening_cash_cents=10000,
    )

    sale = await client.post(
        "/api/v1/sales",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product["id"], "quantity": 1}],
            "amount_received_cents": 6000,
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=auth_headers(token),
    )
    assert sale.status_code == 201, sale.text
    assert sale.json()["total_cents"] == 6000

    preview = await client.get(
        f"/api/v1/cash-cuts/preview?day_session_id={session['id']}",
        headers=auth_headers(token),
    )
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert body["opening_cash_cents"] == 10000
    assert body["expected_cash_cents"] == 16000
    assert body["today_cash_cents"] == 6000
    assert body["prior_cash_cents"] == 0
    assert body["expected_codi_cents"] == 0
    assert body["expected_card_cents"] == 0

    cut = await client.post(
        "/api/v1/cash-cuts",
        json={
            "day_session_id": session["id"],
            "counted_cash_cents": 16000,
        },
        headers=auth_headers(token),
    )
    assert cut.status_code == 201, cut.text
    assert cut.json()["expected_cash_cents"] == 16000
    assert cut.json()["result"] == "completo"

    employee = await create_employee(client, token, nickname="NoPreview")
    login = await login_employee(client, employee["code"])
    forbidden = await client.get(
        f"/api/v1/cash-cuts/preview?day_session_id={session['id']}",
        headers=auth_headers(login["access_token"]),
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["detail"] == "SOLO_DUENO"


async def test_cash_cut_preview_splits_prior_days_without_cut(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """
    Open session with fondo $0, prior-day cash $505 + today $30 → expected $535
    with today_cash_cents / prior_cash_cents split for honest Corte copy.
    """
    owner = await register_owner(client, email="audit-preview-prior@example.com")
    token = owner["access_token"]
    stall = await create_stall(client, token, name="Puesto Acumulado")
    product = await create_product(
        client,
        token,
        name="Producto 5",
        price_cents=500,
    )
    await add_stock(client, token, stall["id"], product["id"], 200)
    session = await open_day_session(
        client,
        token,
        stall["id"],
        opening_cash_cents=0,
    )

    # 101 × $5 = $505 prior-day cash (same open session, no corte).
    prior_sale = await client.post(
        "/api/v1/sales",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product["id"], "quantity": 101}],
            "amount_received_cents": 50500,
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=auth_headers(token),
    )
    assert prior_sale.status_code == 201, prior_sale.text
    assert prior_sale.json()["total_cents"] == 50500

    async with session_factory() as db:
        sale_id = uuid.UUID(prior_sale.json()["id"])
        row = await db.scalar(select(Sale).where(Sale.id == sale_id))
        assert row is not None
        row.created_at = datetime.now(UTC) - timedelta(days=2)
        await db.commit()

    today_sale = await client.post(
        "/api/v1/sales",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product["id"], "quantity": 6}],
            "amount_received_cents": 3000,
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=auth_headers(token),
    )
    assert today_sale.status_code == 201, today_sale.text
    assert today_sale.json()["total_cents"] == 3000

    preview = await client.get(
        f"/api/v1/cash-cuts/preview?day_session_id={session['id']}",
        headers=auth_headers(token),
    )
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert body["opening_cash_cents"] == 0
    assert body["prior_cash_cents"] == 50500
    assert body["today_cash_cents"] == 3000
    assert body["expected_cash_cents"] == 53500
