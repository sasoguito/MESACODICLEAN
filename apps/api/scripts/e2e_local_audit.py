#!/usr/bin/env python3
"""E2E local pre-deploy audit against a running MESA API (uvicorn).

Usage:
  cd apps/api
  uvicorn app.main:app --reload --port 8000   # terminal 1
  python3 scripts/e2e_local_audit.py         # terminal 2

Env:
  MESA_API_BASE  default http://127.0.0.1:8000
"""

from __future__ import annotations

import os
import sys
import uuid
from datetime import date, timedelta
from pathlib import Path

import httpx

BASE = os.environ.get("MESA_API_BASE", "http://127.0.0.1:8000").rstrip("/")
API = f"{BASE}/api/v1"
TINY_PNG = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)
WEB_ROOT = Path(__file__).resolve().parents[2] / "web"


class Fail(Exception):
    pass


def ok(label: str) -> None:
    print(f"  OK  {label}")


def fail(label: str, detail: str) -> None:
    raise Fail(f"FAIL {label}: {detail}")


def headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def owner_payload(email: str, mode: str = "solo", **extra: object) -> dict:
    body = {
        "business_name": f"Audit {mode} {email.split('@')[0]}",
        "mode": mode,
        "owner_name": "Auditor Local",
        "email": email,
        "password": "secreto123",
        "owner_phone": "+52 55 1234 5678",
        "backup_phone": "+52 55 8765 4321",
        "photo_url": None,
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
    body.update(extra)
    return body


def require(resp: httpx.Response, codes: set[int], label: str) -> dict | list | None:
    if resp.status_code not in codes:
        fail(label, f"status={resp.status_code} body={resp.text[:400]}")
    if resp.status_code == 204 or not resp.content:
        return None
    return resp.json()


def stock_qty(client: httpx.Client, token: str, stall_id: str, product_id: str) -> int:
    rows = require(
        client.get(
            f"{API}/stock",
            params={"stall_id": stall_id, "product_id": product_id},
            headers=headers(token),
        ),
        {200},
        "GET stock",
    )
    assert isinstance(rows, list)
    if not rows:
        return 0
    return int(rows[0]["quantity"])


def scenario_a_solo(client: httpx.Client) -> None:
    print("\n[a] Solo → producto sin foto → venta 2 Papas $200/$110 → stock → corte")
    email = f"e2e-solo-{uuid.uuid4().hex[:8]}@example.com"
    owner = require(
        client.post(f"{API}/auth/register-owner", json=owner_payload(email, "solo")),
        {201},
        "register solo",
    )
    assert isinstance(owner, dict)
    token = owner["access_token"]
    assert owner["business"]["mode"] == "solo"
    ok("negocio Solo creado")

    product = require(
        client.post(
            f"{API}/products",
            json={
                "name": "Papas",
                "price_cents": 4500,
                "category": "Comida",
                "photo_url": None,
                "is_available": True,
            },
            headers=headers(token),
        ),
        {201},
        "create product no photo",
    )
    assert isinstance(product, dict)
    assert product["photo_url"] is None
    listed = require(client.get(f"{API}/products", headers=headers(token)), {200}, "list products")
    assert isinstance(listed, list)
    assert any(p["id"] == product["id"] and p["photo_url"] is None for p in listed)
    ok("producto sin foto OK (placeholder en UI)")

    stall = require(
        client.post(
            f"{API}/stalls",
            json={"name": "Puesto Solo", "address": "Centro"},
            headers=headers(token),
        ),
        {201},
        "create stall",
    )
    assert isinstance(stall, dict)
    require(
        client.post(
            f"{API}/inventory/entries",
            json={
                "stall_id": stall["id"],
                "product_id": product["id"],
                "mode": "unidad",
                "units": 10,
            },
            headers=headers(token),
        ),
        {201},
        "add stock",
    )
    session = require(
        client.post(
            f"{API}/day-sessions",
            json={"stall_id": stall["id"], "opening_cash_cents": 0},
            headers=headers(token),
        ),
        {201},
        "open session",
    )
    assert isinstance(session, dict)

    before = stock_qty(client, token, stall["id"], product["id"])
    sale = require(
        client.post(
            f"{API}/sales",
            json={
                "stall_id": stall["id"],
                "day_session_id": session["id"],
                "items": [{"product_id": product["id"], "quantity": 2}],
                "amount_received_cents": 20000,
                "idempotency_key": str(uuid.uuid4()),
                "offline": False,
            },
            headers=headers(token),
        ),
        {200, 201},
        "cash sale",
    )
    assert isinstance(sale, dict)
    assert sale["total_cents"] == 9000
    assert sale["amount_received_cents"] == 20000
    assert sale["change_cents"] == 11000
    after = stock_qty(client, token, stall["id"], product["id"])
    if after != before - 2:
        fail("stock baja", f"before={before} after={after}")
    ok("vende 2 Papas efectivo $200 cambio $110")
    ok(f"stock baja {before} → {after}")

    expected_cash = 0 + 9000
    cut = require(
        client.post(
            f"{API}/cash-cuts",
            json={"day_session_id": session["id"], "counted_cash_cents": expected_cash},
            headers=headers(token),
        ),
        {201},
        "cash cut",
    )
    assert isinstance(cut, dict)
    assert cut["expected_cash_cents"] == expected_cash
    assert cut["difference_cents"] == 0
    assert cut["result"] == "completo"
    ok("corte cuadra OK")


def scenario_b_colaborativo(client: httpx.Client) -> None:
    print("\n[b] Colaborativo → dueño 403 → empleado vende")
    email = f"e2e-colab-{uuid.uuid4().hex[:8]}@example.com"
    owner = require(
        client.post(
            f"{API}/auth/register-owner",
            json=owner_payload(email, "colaborativo"),
        ),
        {201},
        "register colaborativo",
    )
    assert isinstance(owner, dict)
    token = owner["access_token"]
    assert owner["business"]["mode"] == "colaborativo"

    stall = require(
        client.post(
            f"{API}/stalls",
            json={"name": "Puesto Colab"},
            headers=headers(token),
        ),
        {201},
        "stall",
    )
    assert isinstance(stall, dict)
    product = require(
        client.post(
            f"{API}/products",
            json={
                "name": "Papas",
                "price_cents": 4500,
                "category": "Comida",
                "is_available": True,
            },
            headers=headers(token),
        ),
        {201},
        "product",
    )
    assert isinstance(product, dict)
    require(
        client.post(
            f"{API}/inventory/entries",
            json={
                "stall_id": stall["id"],
                "product_id": product["id"],
                "mode": "unidad",
                "units": 5,
            },
            headers=headers(token),
        ),
        {201},
        "stock",
    )
    session = require(
        client.post(
            f"{API}/day-sessions",
            json={"stall_id": stall["id"], "opening_cash_cents": 0},
            headers=headers(token),
        ),
        {201},
        "session",
    )
    assert isinstance(session, dict)

    denied = client.post(
        f"{API}/sales",
        json={
            "stall_id": stall["id"],
            "day_session_id": session["id"],
            "items": [{"product_id": product["id"], "quantity": 1}],
            "amount_received_cents": 4500,
            "idempotency_key": str(uuid.uuid4()),
            "offline": False,
        },
        headers=headers(token),
    )
    if denied.status_code != 403 or denied.json().get("detail") != "ERROR_DUENO_NO_VENDE":
        fail("dueño no vende", f"{denied.status_code} {denied.text}")
    ok("dueño intenta vender → 403 ERROR_DUENO_NO_VENDE")

    employee = require(
        client.post(
            f"{API}/employees",
            json={
                "full_name": "Juan Pérez",
                "nickname": "Juan",
                "phone": "+52 55 2222 3333",
                "backup_phone": "+52 55 4444 5555",
                "address": "Calle 5",
                "emergency_contact": "María +52 55 6666 7777",
                "can_sell": True,
                "can_log_waste_expense": True,
                "can_log_merchandise": False,
                "default_stall_id": stall["id"],
            },
            headers=headers(token),
        ),
        {201},
        "create employee",
    )
    assert isinstance(employee, dict)
    ok(f"empleado creado code={employee['code']}")

    login = require(
        client.post(f"{API}/auth/employee/login", json={"code": employee["code"].lower()}),
        {200},
        "employee login case-insensitive",
    )
    assert isinstance(login, dict)
    emp_token = login["access_token"]
    ok("entra con código (case-insensitive)")

    missing = client.post(f"{API}/auth/employee/login", json={"code": "MESA-NOPE-9999"})
    if missing.status_code != 404 or missing.json().get("detail") != "CODIGO_NO_EXISTE":
        fail("codigo inexistente", f"{missing.status_code} {missing.text}")
    ok("código inexistente → 404 CODIGO_NO_EXISTE")

    sale = require(
        client.post(
            f"{API}/sales",
            json={
                "stall_id": stall["id"],
                "day_session_id": session["id"],
                "items": [{"product_id": product["id"], "quantity": 1}],
                "amount_received_cents": 4500,
                "idempotency_key": str(uuid.uuid4()),
                "offline": False,
            },
            headers=headers(emp_token),
        ),
        {200, 201},
        "employee sale",
    )
    assert isinstance(sale, dict)
    assert sale["employee_id"] == employee["id"]
    ok("empleado vende directo en Vender OK")


def scenario_c_fiado(client: httpx.Client) -> None:
    print("\n[c] Fiado → listado → marcar pagado → saldo 0")
    email = f"e2e-fiado-{uuid.uuid4().hex[:8]}@example.com"
    owner = require(
        client.post(f"{API}/auth/register-owner", json=owner_payload(email, "solo")),
        {201},
        "register",
    )
    assert isinstance(owner, dict)
    token = owner["access_token"]
    due = (date.today() + timedelta(days=3)).isoformat()
    credit = require(
        client.post(
            f"{API}/credits",
            json={
                "customer_name": "Doña Rosa",
                "amount_cents": 8000,
                "due_date": due,
                "note": "fiado audit",
            },
            headers=headers(token),
        ),
        {201},
        "create credit",
    )
    assert isinstance(credit, dict)
    pending = require(
        client.get(f"{API}/credits", params={"status": "pending"}, headers=headers(token)),
        {200},
        "list pending",
    )
    assert isinstance(pending, list)
    assert any(c["id"] == credit["id"] for c in pending)
    ok("aparece en Fiados (pending)")

    paid = require(
        client.post(f"{API}/credits/{credit['id']}/pay", headers=headers(token)),
        {200},
        "mark paid",
    )
    assert isinstance(paid, dict)
    assert paid["status"] == "paid"
    pending2 = require(
        client.get(f"{API}/credits", params={"status": "pending"}, headers=headers(token)),
        {200},
        "list pending after",
    )
    assert isinstance(pending2, list)
    assert not any(c["id"] == credit["id"] for c in pending2)
    ok("Marcar pagado → sale de pendientes (saldo 0 / status paid)")


def scenario_d_photos(client: httpx.Client) -> None:
    print("\n[d] Producto con foto y sin foto")
    email = f"e2e-photo-{uuid.uuid4().hex[:8]}@example.com"
    owner = require(
        client.post(f"{API}/auth/register-owner", json=owner_payload(email, "solo")),
        {201},
        "register",
    )
    assert isinstance(owner, dict)
    token = owner["access_token"]
    with_photo = require(
        client.post(
            f"{API}/products",
            json={
                "name": "Agua",
                "price_cents": 1500,
                "category": "Bebida",
                "photo_url": TINY_PNG,
                "is_available": True,
            },
            headers=headers(token),
        ),
        {201},
        "product with photo",
    )
    assert isinstance(with_photo, dict)
    assert with_photo["photo_url"] == TINY_PNG
    ok("producto con foto OK")

    no_photo = require(
        client.post(
            f"{API}/products",
            json={
                "name": "Tacos",
                "price_cents": 2500,
                "category": "Comida",
                "photo_url": None,
                "is_available": True,
            },
            headers=headers(token),
        ),
        {201},
        "product without photo",
    )
    assert isinstance(no_photo, dict)
    assert no_photo["photo_url"] is None
    ok("producto sin foto (placeholder inicial) OK")


def scenario_e_whatsapp_skip() -> None:
    print("\n[e] WhatsApp Omitir → avanza sin trabarse")
    wa = WEB_ROOT / "app/(app)/whatsapp.tsx"
    pey = WEB_ROOT / "app/(app)/guia-pey.tsx"
    if not wa.exists() or not pey.exists():
        fail("whatsapp files", "missing whatsapp.tsx or guia-pey.tsx")
    wa_src = wa.read_text(encoding="utf-8")
    pey_src = pey.read_text(encoding="utf-8")
    if "async function skipForNow" not in wa_src or 'router.replace("/(app)/cuenta")' not in wa_src:
        fail("whatsapp omitir", "skipForNow no navega a cuenta")
    if "Omitir por ahora" not in wa_src:
        fail("whatsapp omitir", "falta botón Omitir por ahora")
    has_pey_skip = "async function skipForNow" in pey_src
    has_pey_route = 'router.replace("/(app)/vender")' in pey_src
    if not has_pey_skip or not has_pey_route:
        fail("guia pey omitir", "skipForNow no navega a vender")
    ok("WhatsApp Omitir → replace cuenta (sin trabarse)")
    ok("Guía Pey Omitir → replace vender")


def scenario_auth_errors(client: httpx.Client) -> None:
    print("\n[auth] códigos de error esperados")
    bad = client.post(
        f"{API}/auth/login",
        json={"email": "nope@example.com", "password": "wrong-password"},
    )
    detail = None
    try:
        detail = bad.json().get("detail")
    except Exception:
        detail = bad.text
    if bad.status_code != 401 or detail != "CREDENCIALES_INVALIDAS":
        fail("CREDENCIALES_INVALIDAS", f"{bad.status_code} {detail}")
    ok("401 CREDENCIALES_INVALIDAS")

    dup_email = f"e2e-dup-{uuid.uuid4().hex[:8]}@example.com"
    require(
        client.post(f"{API}/auth/register-owner", json=owner_payload(dup_email, "solo")),
        {201},
        "first register",
    )
    again = client.post(f"{API}/auth/register-owner", json=owner_payload(dup_email, "solo"))
    if again.status_code != 409 or again.json().get("detail") != "EMAIL_YA_EXISTE":
        fail("EMAIL_YA_EXISTE", f"{again.status_code} {again.text}")
    ok("409 EMAIL_YA_EXISTE")

    unauth = client.get(f"{API}/products")
    if unauth.status_code not in {401, 403}:
        fail("endpoint sin auth", f"GET /products → {unauth.status_code}")
    ok("GET /products sin token → 401/403")


def main() -> int:
    print(f"MESA E2E local → {BASE}")
    try:
        with httpx.Client(timeout=30.0) as client:
            health = client.get(f"{BASE}/healthz")
            if health.status_code != 200:
                print(
                    f"API no responde en {BASE}/healthz. Arranca: "
                    "uvicorn app.main:app --reload --port 8000",
                    file=sys.stderr,
                )
                return 2
            ok("API /healthz")
            scenario_a_solo(client)
            scenario_b_colaborativo(client)
            scenario_c_fiado(client)
            scenario_d_photos(client)
            scenario_e_whatsapp_skip()
            scenario_auth_errors(client)
        print("\nTODO VERDE — E2E local OK")
        return 0
    except Fail as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except httpx.ConnectError as exc:
        print(f"No se pudo conectar a {BASE}: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
