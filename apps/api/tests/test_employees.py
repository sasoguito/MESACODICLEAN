import uuid

from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.employee import Employee
from tests.helpers import auth_headers, create_employee, register_owner


async def test_owner_creates_employee_and_employee_logs_in(client: AsyncClient) -> None:
    owner = await register_owner(client, email="owner1@example.com")
    employee = await create_employee(client, owner["access_token"])

    assert employee["business_id"] == owner["business"]["id"]
    assert employee["code"].startswith("MESA-JUAN-")
    assert len(employee["code"].rsplit("-", 1)[-1]) == 4
    assert employee["invite_url"].endswith(employee["invite_token"])
    assert employee["status"] == "active"

    login = await client.post(
        "/api/v1/auth/employee/login", json={"code": employee["code"].lower()}
    )
    assert login.status_code == 200, login.text
    body = login.json()
    assert body["user"]["role"] == "employee"
    assert body["employee"]["id"] == employee["id"]
    assert body["business"]["id"] == owner["business"]["id"]
    assert "password_hash" not in body["user"]


async def test_employee_sees_self_but_not_other_employees(client: AsyncClient) -> None:
    owner = await register_owner(client, email="owner2@example.com")
    first = await create_employee(client, owner["access_token"], nickname="Ana")
    second = await create_employee(
        client,
        owner["access_token"],
        full_name="Pedro López",
        nickname="Pedro",
        phone="+52 55 3333 4444",
    )

    login = await client.post(
        "/api/v1/auth/employee/login", json={"code": first["code"]}
    )
    employee_token = login.json()["access_token"]
    headers = auth_headers(employee_token)

    own = await client.get(f"/api/v1/employees/{first['id']}", headers=headers)
    assert own.status_code == 200

    other = await client.get(f"/api/v1/employees/{second['id']}", headers=headers)
    assert other.status_code == 403

    listing = await client.get("/api/v1/employees", headers=headers)
    assert listing.status_code == 403


async def test_employee_can_read_own_business(client: AsyncClient) -> None:
    owner = await register_owner(client, email="owner-read@example.com")
    employee = await create_employee(client, owner["access_token"])
    login = await client.post(
        "/api/v1/auth/employee/login", json={"code": employee["code"]}
    )
    headers = auth_headers(login.json()["access_token"])

    response = await client.get("/api/v1/businesses/me", headers=headers)
    assert response.status_code == 200
    assert response.json()["id"] == owner["business"]["id"]


async def test_employee_cannot_create_employees_or_patch_business(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="owner3@example.com")
    employee = await create_employee(client, owner["access_token"])
    login = await client.post(
        "/api/v1/auth/employee/login", json={"code": employee["code"]}
    )
    headers = auth_headers(login.json()["access_token"])

    create = await client.post(
        "/api/v1/employees",
        json={"full_name": "Otro", "nickname": "Otro", "phone": "+52 55 9999 8888"},
        headers=headers,
    )
    assert create.status_code == 403

    patch = await client.patch(
        "/api/v1/businesses/me", json={"name": "Nuevo nombre"}, headers=headers
    )
    assert patch.status_code == 403


async def test_owner_patches_own_business(client: AsyncClient) -> None:
    owner = await register_owner(client, email="owner4@example.com")
    headers = auth_headers(owner["access_token"])

    response = await client.patch(
        "/api/v1/businesses/me",
        json={"name": "Papas El Güero 2", "colony": "Doctores"},
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()["name"] == "Papas El Güero 2"
    assert response.json()["colony"] == "Doctores"

    invalid = await client.patch(
        "/api/v1/businesses/me", json={"name": None}, headers=headers
    )
    assert invalid.status_code == 422


async def test_inactive_employee_cannot_login(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    owner = await register_owner(client, email="owner5@example.com")
    employee = await create_employee(client, owner["access_token"])

    async with session_factory() as session:
        await session.execute(
            update(Employee)
            .where(Employee.id == uuid.UUID(employee["id"]))
            .values(status="inactive")
        )
        await session.commit()

    response = await client.post(
        "/api/v1/auth/employee/login", json={"code": employee["code"]}
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "EMPLOYEE_INACTIVE"


async def test_cross_tenant_employee_is_404(client: AsyncClient) -> None:
    owner_a = await register_owner(
        client, email="owner-a@example.com", business_name="Negocio A"
    )
    owner_b = await register_owner(
        client, email="owner-b@example.com", business_name="Negocio B"
    )
    employee_a = await create_employee(client, owner_a["access_token"])
    employee_b = await create_employee(
        client, owner_b["access_token"], nickname="Beto"
    )

    headers_a = auth_headers(owner_a["access_token"])
    headers_b = auth_headers(owner_b["access_token"])

    cross = await client.get(
        f"/api/v1/employees/{employee_b['id']}", headers=headers_a
    )
    assert cross.status_code == 403
    assert cross.json()["detail"] == "NEGOCIO_AJENO"

    own = await client.get(
        f"/api/v1/employees/{employee_a['id']}", headers=headers_a
    )
    assert own.status_code == 200

    list_a = await client.get("/api/v1/employees", headers=headers_a)
    list_b = await client.get("/api/v1/employees", headers=headers_b)
    assert [item["id"] for item in list_a.json()] == [employee_a["id"]]
    assert [item["id"] for item in list_b.json()] == [employee_b["id"]]


async def test_missing_employee_is_404(client: AsyncClient) -> None:
    owner = await register_owner(client, email="owner6@example.com")
    response = await client.get(
        f"/api/v1/employees/{uuid.uuid4()}",
        headers=auth_headers(owner["access_token"]),
    )
    assert response.status_code == 404


async def test_employee_login_rate_limit_returns_429(client: AsyncClient) -> None:
    for _ in range(10):
        response = await client.post(
            "/api/v1/auth/employee/login", json={"code": "MESA-NADIE-0000"}
        )
        # Código inexistente: 404 CODIGO_NO_EXISTE (no 401 genérico).
        assert response.status_code == 404
        assert response.json()["detail"] == "CODIGO_NO_EXISTE"

    blocked = await client.post(
        "/api/v1/auth/employee/login", json={"code": "MESA-NADIE-0000"}
    )
    assert blocked.status_code == 429


async def test_owner_patches_employee_and_employee_cannot(client: AsyncClient) -> None:
    owner = await register_owner(client, email="b1-patch@example.com")
    headers = auth_headers(owner["access_token"])
    employee = await create_employee(client, owner["access_token"])

    patched = await client.patch(
        f"/api/v1/employees/{employee['id']}",
        json={
            "full_name": "Juan Actualizado",
            "nickname": "Juanito",
            "can_sell": False,
            "is_trusted": False,
        },
        headers=headers,
    )
    assert patched.status_code == 200, patched.text
    body = patched.json()
    assert body["full_name"] == "Juan Actualizado"
    assert body["nickname"] == "Juanito"
    assert body["can_sell"] is False
    assert body["is_trusted"] is False
    assert body["updated_by_user_id"] == owner["user"]["id"]

    login = await client.post(
        "/api/v1/auth/employee/login", json={"code": body["code"]}
    )
    assert login.status_code == 200, login.text
    employee_headers = auth_headers(login.json()["access_token"])

    forbidden = await client.patch(
        f"/api/v1/employees/{employee['id']}",
        json={"can_sell": True},
        headers=employee_headers,
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["detail"] == "SOLO_DUENO"


async def test_list_employees_status_filter(client: AsyncClient) -> None:
    owner = await register_owner(client, email="b1-list@example.com")
    headers = auth_headers(owner["access_token"])
    active = await create_employee(client, owner["access_token"], nickname="Activo")
    inactive = await create_employee(
        client,
        owner["access_token"],
        full_name="Baja Uno",
        nickname="Baja",
        phone="+52 55 7777 8888",
    )

    deactivated = await client.post(
        f"/api/v1/employees/{inactive['id']}/deactivate",
        headers=headers,
    )
    assert deactivated.status_code == 200, deactivated.text
    assert deactivated.json()["status"] == "inactive"

    default_list = await client.get("/api/v1/employees", headers=headers)
    assert default_list.status_code == 200
    assert [item["id"] for item in default_list.json()] == [active["id"]]

    inactive_list = await client.get(
        "/api/v1/employees?status=inactive", headers=headers
    )
    assert [item["id"] for item in inactive_list.json()] == [inactive["id"]]

    all_list = await client.get("/api/v1/employees?status=all", headers=headers)
    assert {item["id"] for item in all_list.json()} == {active["id"], inactive["id"]}


async def test_deactivate_blocks_login_and_invalidates_code(
    client: AsyncClient,
) -> None:
    owner = await register_owner(client, email="b1-deactivate@example.com")
    headers = auth_headers(owner["access_token"])
    employee = await create_employee(client, owner["access_token"])
    old_code = employee["code"]

    login = await client.post(
        "/api/v1/auth/employee/login", json={"code": old_code}
    )
    assert login.status_code == 200
    refresh = login.json()["refresh_token"]

    deactivated = await client.post(
        f"/api/v1/employees/{employee['id']}/deactivate",
        headers=headers,
    )
    assert deactivated.status_code == 200
    assert deactivated.json()["status"] == "inactive"
    assert deactivated.json()["code"] != old_code

    blocked = await client.post(
        "/api/v1/auth/employee/login", json={"code": old_code}
    )
    assert blocked.status_code == 404
    assert blocked.json()["detail"] == "CODIGO_NO_EXISTE"

    new_code_login = await client.post(
        "/api/v1/auth/employee/login",
        json={"code": deactivated.json()["code"]},
    )
    assert new_code_login.status_code == 403
    assert new_code_login.json()["detail"] == "EMPLOYEE_INACTIVE"

    refresh_resp = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": refresh}
    )
    assert refresh_resp.status_code == 401


async def test_reactivate_generates_new_code(client: AsyncClient) -> None:
    owner = await register_owner(client, email="b1-reactivate@example.com")
    headers = auth_headers(owner["access_token"])
    employee = await create_employee(client, owner["access_token"])
    old_code = employee["code"]

    deactivated = await client.post(
        f"/api/v1/employees/{employee['id']}/deactivate",
        headers=headers,
    )
    assert deactivated.status_code == 200
    deactivated_code = deactivated.json()["code"]

    reactivated = await client.post(
        f"/api/v1/employees/{employee['id']}/reactivate",
        headers=headers,
    )
    assert reactivated.status_code == 200, reactivated.text
    body = reactivated.json()
    assert body["status"] == "active"
    assert body["code"] != old_code
    assert body["code"] != deactivated_code
    assert body["code"].startswith("MESA-")

    login = await client.post(
        "/api/v1/auth/employee/login", json={"code": body["code"]}
    )
    assert login.status_code == 200, login.text


async def test_patch_deactivate_cross_business_is_404(client: AsyncClient) -> None:
    owner_a = await register_owner(
        client, email="b1-cross-a@example.com", business_name="Negocio A"
    )
    owner_b = await register_owner(
        client, email="b1-cross-b@example.com", business_name="Negocio B"
    )
    employee_b = await create_employee(
        client, owner_b["access_token"], nickname="Beto"
    )
    headers_a = auth_headers(owner_a["access_token"])

    patch = await client.patch(
        f"/api/v1/employees/{employee_b['id']}",
        json={"full_name": "Hack"},
        headers=headers_a,
    )
    assert patch.status_code == 404
    assert patch.json()["detail"] == "EMPLEADO_NO_ENCONTRADO"

    deactivate = await client.post(
        f"/api/v1/employees/{employee_b['id']}/deactivate",
        headers=headers_a,
    )
    assert deactivate.status_code == 404
    assert deactivate.json()["detail"] == "EMPLEADO_NO_ENCONTRADO"

    reactivate = await client.post(
        f"/api/v1/employees/{employee_b['id']}/reactivate",
        headers=headers_a,
    )
    assert reactivate.status_code == 404
    assert reactivate.json()["detail"] == "EMPLEADO_NO_ENCONTRADO"


async def test_deactivate_with_open_session_returns_409(
    client: AsyncClient,
) -> None:
    from tests.helpers import create_stall, login_employee, open_day_session

    owner = await register_owner(
        client, email="b1-open-session@example.com", mode="colaborativo"
    )
    headers = auth_headers(owner["access_token"])
    stall = await create_stall(client, owner["access_token"])
    employee = await create_employee(
        client,
        owner["access_token"],
        default_stall_id=stall["id"],
    )
    emp_login = await login_employee(client, employee["code"])
    await open_day_session(client, emp_login["access_token"], stall["id"])

    blocked = await client.post(
        f"/api/v1/employees/{employee['id']}/deactivate",
        headers=headers,
    )
    assert blocked.status_code == 409
    assert blocked.json()["detail"] == "EMPLOYEE_HAS_OPEN_SESSION"

    forced = await client.post(
        f"/api/v1/employees/{employee['id']}/deactivate?force=true",
        headers=headers,
    )
    assert forced.status_code == 200, forced.text
    assert forced.json()["status"] == "inactive"

    current = await client.get(
        f"/api/v1/day-sessions/current?stall_id={stall['id']}",
        headers=headers,
    )
    assert current.status_code == 200
    sessions = current.json()
    assert len(sessions) == 1
    assert sessions[0]["opened_by_user_id"] == owner["user"]["id"]
    assert sessions[0]["status"] == "open"
