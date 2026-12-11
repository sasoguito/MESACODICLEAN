import re
import secrets
import unicodedata
import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal, require_owner
from app.core.config import get_settings
from app.core.crypto import encrypt_secret
from app.core.db import get_db
from app.models.day_session import DaySession
from app.models.employee import Employee
from app.models.refresh_token import RefreshToken
from app.models.stall import Stall
from app.models.user import User
from app.schemas.employee import (
    EmployeeCreatedOut,
    EmployeeCreateRequest,
    EmployeeOut,
    EmployeeUpdateRequest,
)

router = APIRouter()


def _code_slug(nickname: str) -> str:
    normalized = (
        unicodedata.normalize("NFKD", nickname)
        .encode("ascii", "ignore")
        .decode("ascii")
    )
    cleaned = re.sub(r"[^A-Za-z0-9]", "", normalized).upper()
    return (cleaned or "EMP")[:12]


async def _generate_unique_code(db: AsyncSession, nickname: str) -> str:
    slug = _code_slug(nickname)
    for _ in range(10):
        code = f"MESA-{slug}-{secrets.randbelow(10000):04d}"
        exists = await db.scalar(select(Employee.id).where(Employee.code == code))
        if exists is None:
            return code
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="NO_SE_PUDO_GENERAR_CODIGO",
    )


async def _generate_deactivated_code(db: AsyncSession) -> str:
    for _ in range(10):
        code = f"INACTIVE-{secrets.token_hex(16)}"
        exists = await db.scalar(select(Employee.id).where(Employee.code == code))
        if exists is None:
            return code
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="NO_SE_PUDO_GENERAR_CODIGO",
    )


async def _get_employee_for_owner(
    db: AsyncSession,
    *,
    business_id: uuid.UUID,
    employee_id: uuid.UUID,
) -> Employee:
    employee = await db.get(Employee, employee_id)
    if employee is None or employee.business_id != business_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="EMPLEADO_NO_ENCONTRADO",
        )
    return employee


async def _ensure_nickname_available(
    db: AsyncSession,
    *,
    business_id: uuid.UUID,
    nickname: str,
    exclude_employee_id: uuid.UUID | None = None,
) -> None:
    query = select(Employee.id).where(
        Employee.business_id == business_id,
        Employee.nickname == nickname,
        Employee.status == "active",
    )
    if exclude_employee_id is not None:
        query = query.where(Employee.id != exclude_employee_id)
    exists = await db.scalar(query)
    if exists is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="APODO_DUPLICADO",
        )


async def _ensure_active_stall(
    db: AsyncSession,
    *,
    business_id: uuid.UUID,
    stall_id: uuid.UUID,
) -> Stall:
    stall = await db.get(Stall, stall_id)
    if stall is None or stall.business_id != business_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PUESTO_NO_ENCONTRADO",
        )
    if not stall.is_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PUESTO_INACTIVO",
        )
    return stall


async def _employee_user(db: AsyncSession, employee_id: uuid.UUID) -> User | None:
    return await db.scalar(select(User).where(User.employee_id == employee_id))


async def _revoke_employee_sessions(db: AsyncSession, user_id: uuid.UUID) -> None:
    await db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.user_id == user_id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(UTC))
    )


@router.post("", response_model=EmployeeCreatedOut, status_code=status.HTTP_201_CREATED)
async def create_employee(
    payload: EmployeeCreateRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> EmployeeCreatedOut:
    if payload.default_stall_id is not None:
        await _ensure_active_stall(
            db,
            business_id=principal.business_id,
            stall_id=payload.default_stall_id,
        )

    await _ensure_nickname_available(
        db,
        business_id=principal.business_id,
        nickname=payload.nickname,
    )

    code = await _generate_unique_code(db, payload.nickname)
    employee = Employee(
        business_id=principal.business_id,
        full_name=payload.full_name,
        nickname=payload.nickname,
        phone=payload.phone,
        backup_phone=payload.backup_phone,
        address=payload.address,
        emergency_contact=payload.emergency_contact,
        photo_url=payload.photo_url,
        whatsapp_number=(
            encrypt_secret(payload.whatsapp_number) if payload.whatsapp_number else None
        ),
        default_stall_id=payload.default_stall_id,
        can_sell=payload.can_sell,
        can_log_waste_expense=payload.can_log_waste_expense,
        can_log_merchandise=payload.can_log_merchandise,
        is_trusted=payload.is_trusted,
        code=code,
        invite_token=secrets.token_urlsafe(24),
        status="active",
        updated_by_user_id=principal.user.id,
    )
    db.add(employee)

    try:
        await db.flush()
        db.add(
            User(
                business_id=principal.business_id,
                email=None,
                password_hash=None,
                role="employee",
                employee_id=employee.id,
            )
        )
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="CODIGO_DUPLICADO",
        ) from exc

    base = EmployeeOut.model_validate(employee).model_dump()
    return EmployeeCreatedOut(
        **base,
        invite_token=employee.invite_token,
        invite_url=(
            f"{get_settings().app_base_url.rstrip('/')}/join/{employee.invite_token}"
        ),
    )


@router.get("", response_model=list[EmployeeOut])
async def list_employees(
    status_filter: Literal["active", "inactive", "all"] = Query(
        default="active",
        alias="status",
    ),
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> list[EmployeeOut]:
    query = select(Employee).where(Employee.business_id == principal.business_id)
    if status_filter != "all":
        query = query.where(Employee.status == status_filter)
    result = await db.scalars(query.order_by(Employee.created_at.asc()))
    return [EmployeeOut.model_validate(employee) for employee in result.all()]


@router.post("/register-owner-as-employee", response_model=EmployeeCreatedOut)
async def register_owner_as_employee(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> EmployeeCreatedOut:
    """Crea un empleado con el nombre del dueño para que pueda vender con código."""
    from app.models.business import Business

    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )
    existing = await db.scalar(
        select(Employee).where(
            Employee.business_id == principal.business_id,
            Employee.nickname == "DUEÑO",
            Employee.status == "active",
        )
    )
    if existing is not None:
        base = EmployeeOut.model_validate(existing).model_dump()
        return EmployeeCreatedOut(
            **base,
            invite_token=existing.invite_token or "",
            invite_url="",
        )

    code = await _generate_unique_code(db, "DUEÑO")
    employee = Employee(
        business_id=principal.business_id,
        full_name=business.owner_name,
        nickname="DUEÑO",
        phone=business.owner_phone,
        can_sell=True,
        can_log_waste_expense=True,
        can_log_merchandise=True,
        is_trusted=True,
        code=code,
        invite_token=secrets.token_urlsafe(24),
        status="active",
        updated_by_user_id=principal.user.id,
    )
    db.add(employee)
    await db.flush()
    db.add(
        User(
            business_id=principal.business_id,
            email=None,
            password_hash=None,
            role="employee",
            employee_id=employee.id,
        )
    )
    await db.commit()
    await db.refresh(employee)
    base = EmployeeOut.model_validate(employee).model_dump()
    return EmployeeCreatedOut(
        **base,
        invite_token=employee.invite_token or "",
        invite_url="",
    )


@router.patch("/{employee_id}", response_model=EmployeeOut)
async def update_employee(
    employee_id: uuid.UUID,
    payload: EmployeeUpdateRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> EmployeeOut:
    employee = await _get_employee_for_owner(
        db,
        business_id=principal.business_id,
        employee_id=employee_id,
    )
    data = payload.model_dump(exclude_unset=True)

    if "full_name" in data and data["full_name"] is None:
        raise HTTPException(status_code=422, detail="NOMBRE_REQUERIDO")
    if "nickname" in data and data["nickname"] is None:
        raise HTTPException(status_code=422, detail="APODO_REQUERIDO")
    if "phone" in data and data["phone"] is None:
        raise HTTPException(status_code=422, detail="TELEFONO_REQUERIDO")

    if "nickname" in data and data["nickname"] != employee.nickname:
        await _ensure_nickname_available(
            db,
            business_id=principal.business_id,
            nickname=data["nickname"],
            exclude_employee_id=employee.id,
        )

    if "default_stall_id" in data and data["default_stall_id"] is not None:
        await _ensure_active_stall(
            db,
            business_id=principal.business_id,
            stall_id=data["default_stall_id"],
        )

    if "whatsapp_number" in data:
        value = data["whatsapp_number"]
        data["whatsapp_number"] = encrypt_secret(value) if value else None

    for field, value in data.items():
        setattr(employee, field, value)

    employee.updated_by_user_id = principal.user.id

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="EMPLEADO_CONFLICTO",
        ) from exc
    await db.refresh(employee)
    return EmployeeOut.model_validate(employee)


@router.post("/{employee_id}/deactivate", response_model=EmployeeOut)
async def deactivate_employee(
    employee_id: uuid.UUID,
    force: bool = Query(default=False),
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> EmployeeOut:
    employee = await _get_employee_for_owner(
        db,
        business_id=principal.business_id,
        employee_id=employee_id,
    )
    if employee.status != "active":
        return EmployeeOut.model_validate(employee)

    user = await _employee_user(db, employee.id)
    if user is not None:
        open_sessions = (
            await db.scalars(
                select(DaySession).where(
                    DaySession.business_id == principal.business_id,
                    DaySession.opened_by_user_id == user.id,
                    DaySession.status == "open",
                )
            )
        ).all()
        if open_sessions:
            if not force:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="EMPLOYEE_HAS_OPEN_SESSION",
                )
            for session in open_sessions:
                session.opened_by_user_id = principal.user.id

        await _revoke_employee_sessions(db, user.id)
        user.is_active = False

    employee.status = "inactive"
    employee.code = await _generate_deactivated_code(db)
    employee.invite_token = secrets.token_urlsafe(24)
    employee.updated_by_user_id = principal.user.id
    await db.commit()
    await db.refresh(employee)
    return EmployeeOut.model_validate(employee)


@router.post("/{employee_id}/reactivate", response_model=EmployeeOut)
async def reactivate_employee(
    employee_id: uuid.UUID,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> EmployeeOut:
    employee = await _get_employee_for_owner(
        db,
        business_id=principal.business_id,
        employee_id=employee_id,
    )
    if employee.status == "active":
        return EmployeeOut.model_validate(employee)

    await _ensure_nickname_available(
        db,
        business_id=principal.business_id,
        nickname=employee.nickname,
        exclude_employee_id=employee.id,
    )

    employee.status = "active"
    employee.code = await _generate_unique_code(db, employee.nickname)
    employee.invite_token = secrets.token_urlsafe(24)
    employee.updated_by_user_id = principal.user.id

    user = await _employee_user(db, employee.id)
    if user is not None:
        user.is_active = True

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="CODIGO_DUPLICADO",
        ) from exc
    await db.refresh(employee)
    return EmployeeOut.model_validate(employee)


@router.post("/{employee_id}/regenerate-code", response_model=EmployeeOut)
async def regenerate_employee_code(
    employee_id: uuid.UUID,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> EmployeeOut:
    employee = await _get_employee_for_owner(
        db,
        business_id=principal.business_id,
        employee_id=employee_id,
    )
    if employee.status != "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="EMPLOYEE_INACTIVE",
        )
    employee.code = await _generate_unique_code(db, employee.nickname)
    employee.updated_by_user_id = principal.user.id
    await db.commit()
    await db.refresh(employee)
    return EmployeeOut.model_validate(employee)


@router.get("/{employee_id}", response_model=EmployeeOut)
async def get_employee(
    employee_id: uuid.UUID,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> EmployeeOut:
    if (
        principal.role == "employee"
        and principal.employee is not None
        and principal.employee.id != employee_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SOLO_TU_PERFIL",
        )

    employee = await db.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="EMPLEADO_NO_ENCONTRADO",
        )
    if employee.business_id != principal.business_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="NEGOCIO_AJENO",
        )
    return EmployeeOut.model_validate(employee)
