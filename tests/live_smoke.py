"""
Smoke against the live MESA API.

Requiere MESA_LIVE=1. Reutiliza una cuenta de prueba (login) y limpia stalls/productos
creados en la corrida. No registra dueños nuevos en cada ejecución salvo el primer setup.

  MESA_LIVE=1 python3 tests/live_smoke.py

Opcional:
  MESA_LIVE_EMAIL / MESA_LIVE_PASSWORD  (default: mesa.live.smoke@example.com / Mesa-pos-123)
  MESA_LIVE_BASE                        (default: https://mesa-api-z7ww.onrender.com)
"""

from __future__ import annotations

import json
import os
import secrets
import sys
import urllib.error
import urllib.request

BASE = os.environ.get("MESA_LIVE_BASE", "https://mesa-api-z7ww.onrender.com")
EMAIL = os.environ.get("MESA_LIVE_EMAIL", "mesa.live.smoke@example.com")
PASSWORD = os.environ.get("MESA_LIVE_PASSWORD", "Mesa-pos-123")


def call(method, path, body=None, token=None):
    data = None if body is None else json.dumps(body).encode()
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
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


def ensure_owner_token() -> str:
    status, auth = call("POST", "/api/v1/auth/login", {"email": EMAIL, "password": PASSWORD})
    if status in {200, 201}:
        return auth["access_token"]

    status, auth = call(
        "POST",
        "/api/v1/auth/register-owner",
        {
            "business_name": "MESA Live Smoke",
            "mode": "solo",
            "owner_name": "Ana Prueba",
            "email": EMAIL,
            "password": PASSWORD,
            "owner_phone": "5512345678",
            "timezone": "America/Mexico_City",
        },
    )
    auth = need(status, auth, {200, 201})
    return auth["access_token"]


def cleanup(token: str, stall_id: str | None, product_ids: list[str]):
    for product_id in product_ids:
        call("DELETE", f"/api/v1/products/{product_id}", token=token)
    if stall_id:
        call("DELETE", f"/api/v1/stalls/{stall_id}", token=token)


def main():
    if os.environ.get("MESA_LIVE") != "1":
        print("SKIP live_smoke: set MESA_LIVE=1 to run against production API", file=sys.stderr)
        raise SystemExit(0)

    token = ensure_owner_token()
    stall_id = None
    product_ids: list[str] = []

    try:
        status, me = call("GET", "/api/v1/auth/me", token=token)
        me = need(status, me, {200})
        assert me["user"]["email"] == EMAIL

        need(*call("PATCH", "/api/v1/businesses/me", {"mode": "solo"}, token), {200})

        status, stall = call("POST", "/api/v1/stalls", {"name": "Smoke Stall"}, token)
        stall = need(status, stall, {200, 201})
        stall_id = stall["id"]

        status, product = call(
            "POST",
            "/api/v1/products",
            {
                "name": "Taco pastor",
                "price_cents": 1800,
                "category": "Comida",
                "is_available": True,
            },
            token,
        )
        product = need(status, product, {200, 201})
        product_ids.append(product["id"])

        status, entry = call(
            "POST",
            "/api/v1/inventory/entries",
            {
                "stall_id": stall["id"],
                "product_id": product["id"],
                "mode": "unidad",
                "units": 5,
            },
            token,
        )
        need(status, entry, {200, 201})

        status, day = call(
            "POST",
            "/api/v1/day-sessions",
            {"stall_id": stall["id"], "opening_cash_cents": 0},
            token,
        )
        day = need(status, day, {200, 201})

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

        status, emp_auth = call(
            "POST", "/api/v1/auth/employee/login", {"code": read_employee["code"]}
        )
        emp_auth = need(status, emp_auth, {200, 201})
        assert emp_auth["user"]["role"] == "employee"

        # Colaborativo: reusa la misma cuenta (no registra otra).
        need(*call("PATCH", "/api/v1/businesses/me", {"mode": "colaborativo"}, token), {200})
        status, denied = call(
            "POST",
            "/api/v1/sales",
            {
                "stall_id": stall["id"],
                "day_session_id": day["id"],
                "items": [{"product_id": product["id"], "quantity": 1}],
                "amount_received_cents": 1800,
                "idempotency_key": secrets.token_hex(16),
            },
            token,
        )
        assert status == 403 and denied.get("detail") == "ERROR_DUENO_NO_VENDE", denied
        call("PATCH", "/api/v1/businesses/me", {"mode": "solo"}, token)

        print("LIVE_OK", EMAIL, "folio", read_sale["folio"], "day", day["status"])
    finally:
        cleanup(token, stall_id, product_ids)


if __name__ == "__main__":
    main()
