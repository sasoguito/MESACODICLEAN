"""B9 — soft-delete products via archived_at."""

from __future__ import annotations

import uuid

from httpx import AsyncClient

from tests.helpers import (
    add_stock,
    auth_headers,
    create_product,
    create_stall,
    open_day_session,
    register_owner,
)


async def test_delete_product_sets_archived_at_and_list_filters(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="b9-archive@example.com")
    token = owner["access_token"]
    headers = auth_headers(token)

    keep = await create_product(client, token, name="Papas")
    archive = await create_product(
        client, token, name="Chicharrones", price_cents=3000
    )

    deleted = await client.delete(
        f"/api/v1/products/{archive['id']}", headers=headers
    )
    assert deleted.status_code == 204

    listed = await client.get("/api/v1/products", headers=headers)
    assert listed.status_code == 200
    ids = [item["id"] for item in listed.json()]
    assert keep["id"] in ids
    assert archive["id"] not in ids

    with_archived = await client.get(
        "/api/v1/products?include_archived=true", headers=headers
    )
    assert with_archived.status_code == 200
    archived_rows = {
        item["id"]: item for item in with_archived.json()
    }
    assert keep["id"] in archived_rows
    assert archive["id"] in archived_rows
    assert archived_rows[archive["id"]]["archived_at"] is not None
    assert archived_rows[archive["id"]]["is_available"] is False
    assert archived_rows[keep["id"]]["archived_at"] is None

    by_id = await client.get(
        f"/api/v1/products/{archive['id']}", headers=headers
    )
    assert by_id.status_code == 200
    body = by_id.json()
    assert body["archived_at"] is not None
    assert body["is_available"] is False


async def test_past_sale_keeps_product_id_after_archive(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="b9-sale-archive@example.com")
    token = owner["access_token"]
    headers = auth_headers(token)

    stall = await create_stall(client, token, name="Puesto B9")
    product = await create_product(client, token, name="Papas", price_cents=4500)
    await add_stock(client, token, stall["id"], product["id"], 5)
    session = await open_day_session(client, token, stall["id"])

    sale = await client.post(
        "/api/v1/sales",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product["id"], "quantity": 1}],
            "amount_received_cents": 4500,
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=headers,
    )
    assert sale.status_code in (200, 201), sale.text
    sale_body = sale.json()
    assert sale_body["items"][0]["product_id"] == product["id"]

    deleted = await client.delete(
        f"/api/v1/products/{product['id']}", headers=headers
    )
    assert deleted.status_code == 204

    fetched = await client.get(
        f"/api/v1/sales/{sale_body['id']}", headers=headers
    )
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["items"][0]["product_id"] == product["id"]
    assert fetched.json()["items"][0]["product_name"] == "Papas"

    # New sales must not use the archived product.
    blocked = await client.post(
        "/api/v1/sales",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product["id"], "quantity": 1}],
            "amount_received_cents": 4500,
            "idempotency_key": str(uuid.uuid4()),
        },
        headers=headers,
    )
    assert blocked.status_code == 409
    assert blocked.json()["detail"] == "PRODUCTO_AGOTADO"
