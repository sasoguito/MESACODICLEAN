"""Smoke against the live MESA API. Run: python tests/live_smoke.py"""

import json
import secrets
import time
import urllib.error
import urllib.request

BASE = "https://mesa-api-z7ww.onrender.com"
STAMP = str(int(time.time()))


def call(method, path, body=None, token=None):
    data = None if body is None else json.dumps(body).encode()
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=40) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raw = error.read()
        payload = json.loads(raw) if raw else {"detail": error.reason}
        return error.code, payload


def need(status, payload, expected):
    if status not in expected:
        raise SystemExit(f"{status} {payload}")
    return payload


def main():
    email = f"mesa.ui.{STAMP}@example.com"
    status, auth = call(
        "POST",
        "/api/v1/auth/register-owner",
        {
            "business_name": f"Puesto UI {STAMP}",
            "mode": "solo",
            "owner_name": "Ana Prueba",
            "email": email,
            "password": "Mesa-pos-123",
            "owner_phone": "5512345678",
            "timezone": "America/Mexico_City",
        },
    )
    auth = need(status, auth, {200, 201})
    token = auth["access_token"]
    status, me = call("GET", "/api/v1/auth/me", token=token)
    me = need(status, me, {200})
    assert me["user"]["email"] == email

    status, stall = call("POST", "/api/v1/stalls", {"name": "La Esquina"}, token)
    stall = need(status, stall, {200, 201})
    status, read_stall = call("GET", f"/api/v1/stalls/{stall['id']}", token=token)
    read_stall = need(status, read_stall, {200})
    assert read_stall["name"] == "La Esquina"

    status, product = call(
        "POST",
        "/api/v1/products",
        {"name": "Taco pastor", "price_cents": 1800, "category": "Comida", "is_available": True},
        token,
    )
    product = need(status, product, {200, 201})
    status, read_product = call("GET", f"/api/v1/products/{product['id']}", token=token)
    read_product = need(status, read_product, {200})
    assert read_product["price_cents"] == 1800

    status, entry = call(
        "POST",
        "/api/v1/inventory/entries",
        {"stall_id": stall["id"], "product_id": product["id"], "mode": "unidad", "units": 5},
        token,
    )
    entry = need(status, entry, {200, 201})
    status, stock = call("GET", f"/api/v1/stock?stall_id={stall['id']}&product_id={product['id']}", token=token)
    stock = need(status, stock, {200})
    assert any(item["quantity"] >= 5 for item in stock)

    status, day = call(
        "POST",
        "/api/v1/day-sessions",
        {"stall_id": stall["id"], "opening_cash_cents": 0},
        token,
    )
    day = need(status, day, {200, 201})
    status, sessions = call("GET", f"/api/v1/day-sessions/current?stall_id={stall['id']}", token=token)
    sessions = need(status, sessions, {200})
    assert any(item["id"] == day["id"] for item in sessions)

    status, sale = call(
        "POST",
        "/api/v1/sales",
        {
            "stall_id": stall["id"],
            "day_session_id": day["id"],
            "items": [{"product_id": product["id"], "quantity": 1}],
            "amount_received_cents": 2000,
            "idempotency_key": secrets.token_hex(16),
            "client_created_at": "2026-12-10T01:00:00Z",
        },
        token,
    )
    sale = need(status, sale, {200, 201})
    status, read_sale = call("GET", f"/api/v1/sales/{sale['id']}", token=token)
    read_sale = need(status, read_sale, {200})
    assert read_sale["total_cents"] == 1800

    status, credit = call(
        "POST",
        "/api/v1/credits",
        {"customer_name": "Luis", "amount_cents": 500, "due_date": "2026-12-20", "stall_id": stall["id"]},
        token,
    )
    credit = need(status, credit, {200, 201})
    status, credits = call("GET", "/api/v1/credits", token=token)
    credits = need(status, credits, {200})
    assert any(item["id"] == credit["id"] for item in credits)

    status, waste = call(
        "POST",
        "/api/v1/inventory/waste",
        {"stall_id": stall["id"], "product_id": product["id"], "quantity": 1, "reason": "roto"},
        token,
    )
    need(status, waste, {200, 201})

    status, expense = call(
        "POST",
        "/api/v1/expenses",
        {"stall_id": stall["id"], "amount_cents": 300, "concept": "Hielo", "payment_source": "cash"},
        token,
    )
    expense = need(status, expense, {200, 201})
    status, expenses = call("GET", "/api/v1/expenses", token=token)
    expenses = need(status, expenses, {200})
    assert any(item["id"] == expense["id"] for item in expenses)

    status, summary = call("GET", "/api/v1/reports/summary?period=today", token=token)
    summary = need(status, summary, {200})
    assert summary["sales"]["sales_count"] >= 1

    status, employee = call(
        "POST",
        "/api/v1/employees",
        {
            "full_name": "Luis Mora",
            "nickname": "Luis",
            "phone": "5587654321",
            "default_stall_id": stall["id"],
            "can_sell": True,
        },
        token,
    )
    employee = need(status, employee, {200, 201})
    status, read_employee = call("GET", f"/api/v1/employees/{employee['id']}", token=token)
    read_employee = need(status, read_employee, {200})
    assert read_employee["code"]

    status, emp_auth = call("POST", "/api/v1/auth/employee/login", {"code": read_employee["code"]})
    emp_auth = need(status, emp_auth, {200, 201})
    assert emp_auth["user"]["role"] == "employee"

    status, collab = call(
        "POST",
        "/api/v1/auth/register-owner",
        {
            "business_name": f"Supervisa {STAMP}",
            "mode": "colaborativo",
            "owner_name": "Ana Supervisa",
            "email": f"mesa.sup.{STAMP}@example.com",
            "password": "Mesa-pos-123",
            "owner_phone": "5511112233",
        },
    )
    collab = need(status, collab, {200, 201})
    owner = collab["access_token"]
    status, stall2 = call("POST", "/api/v1/stalls", {"name": "Puesto 2"}, owner)
    stall2 = need(status, stall2, {200, 201})
    status, product2 = call("POST", "/api/v1/products", {"name": "Agua", "price_cents": 2500, "category": "Bebida"}, owner)
    product2 = need(status, product2, {200, 201})
    status, day2 = call("POST", "/api/v1/day-sessions", {"stall_id": stall2["id"], "opening_cash_cents": 0}, owner)
    day2 = need(status, day2, {200, 201})
    status, denied = call(
        "POST",
        "/api/v1/sales",
        {
            "stall_id": stall2["id"],
            "day_session_id": day2["id"],
            "items": [{"product_id": product2["id"], "quantity": 1}],
            "amount_received_cents": 2500,
            "idempotency_key": secrets.token_hex(16),
        },
        owner,
    )
    assert status == 403 and denied.get("detail") == "ERROR_DUENO_NO_VENDE", denied
    print("LIVE_OK", email, "folio", read_sale["folio"], "day", day["status"])


if __name__ == "__main__":
    main()
