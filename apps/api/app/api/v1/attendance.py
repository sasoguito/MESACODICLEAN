import re
import uuid
from datetime import UTC, date, datetime
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    Principal,
    client_ip,
    enforce_rate_limit,
    get_current_principal,
    get_rate_limiter,
    require_owner,
)
from app.core.business_time import local_day
from app.core.config import get_settings
from app.core.db import get_db
from app.models.attendance import Attendance
from app.models.business import Business
from app.models.employee import Employee
from app.schemas.attendance import (
    AttendanceCheckInRequest,
    AttendanceCoverRequest,
    AttendanceListResponse,
    AttendanceOut,
    AttendanceRespondRequest,
    CoverageOut,
)
from app.services.attendance_reminders import notify_missing_replies, send_untrusted_reminders
from app.services.notifications import notify

router = APIRouter()

_RESPONSE_STATUS = {"yes": "present", "no": "absent", "late": "late"}


async def _business_work_date(
    db: AsyncSession, business_id: uuid.UUID, work_date: date | None
) -> date:
    if work_date is not None:
        return work_date
    business = await db.get(Business, business_id)
    tz_name = business.timezone if business is not None else None
    return local_day(tz_name)


def _require_employee(principal: Principal) -> Employee:
    if principal.role != "employee" or principal.employee is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SOLO_EMPLEADO",
        )
    return principal.employee


async def _get_attendance_or_404(
    db: AsyncSession, business_id: uuid.UUID, attendance_id: uuid.UUID
) -> Attendance:
    record = await db.scalar(
        select(Attendance).where(
            Attendance.id == attendance_id,
            Attendance.business_id == business_id,
        )
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="ASISTENCIA_NO_ENCONTRADA",
        )
    return record


@router.post("/respond", response_model=CoverageOut)
async def respond_attendance(
    payload: AttendanceRespondRequest,
    request: Request,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> CoverageOut:
    employee = _require_employee(principal)
    limiter = get_rate_limiter(request)
    await enforce_rate_limit(
        limiter, f"attendance:respond:ip:{client_ip(request)}"
    )

    work_date = await _business_work_date(
        db, principal.business_id, payload.work_date
    )
    new_status = _RESPONSE_STATUS[payload.response]

    record = await db.scalar(
        select(Attendance)
        .where(
            Attendance.business_id == principal.business_id,
            Attendance.employee_id == employee.id,
            Attendance.work_date == work_date,
        )
        .with_for_update()
    )
    if record is None:
        record = Attendance(
            business_id=principal.business_id,
            employee_id=employee.id,
            stall_id=employee.default_stall_id,
            work_date=work_date,
            status=new_status,
        )
        db.add(record)
        await db.flush()
    else:
        record.status = new_status

    coverage_url = None
    coverage_payload = None
    if record.status == "absent":
        body = (
            f"{employee.nickname} no va el {work_date.isoformat()}. "
            "¿A quién le aviso para cubrir?"
        )
        coverage_payload = {
            "employee_id": str(employee.id),
            "employee_name": employee.full_name,
            "nickname": employee.nickname,
            "work_date": work_date.isoformat(),
            "stall_id": str(record.stall_id) if record.stall_id else None,
        }
        await notify(
            db,
            business_id=principal.business_id,
            trigger="employee_no_go",
            title=f"{employee.nickname} no va mañana",
            body=body,
            payload=coverage_payload,
            dedupe_key=f"employee_no_go:{employee.id}:{work_date.isoformat()}",
            whatsapp=True,
        )
        business = await db.get(Business, principal.business_id)
        if business is not None:
            message = (
                f"{employee.nickname} no va el {work_date.isoformat()}. "
                "¿A quién le aviso para cubrir?"
            )
            owner_digits = re.sub(r"\D", "", business.owner_phone)
            coverage_url = f"https://wa.me/{owner_digits}?text={quote(message)}"
    else:
        label = "llegará" if record.status == "present" else "llegará tarde"
        await notify(
            db,
            business_id=principal.business_id,
            trigger="attendance",
            title=f"{employee.nickname} confirmó asistencia",
            body=f"{employee.nickname} {label} el {work_date.isoformat()}.",
            payload={
                "employee_id": str(employee.id),
                "work_date": work_date.isoformat(),
                "status": record.status,
                "stall_id": str(record.stall_id) if record.stall_id else None,
            },
            dedupe_key=(
                f"attendance:{employee.id}:{work_date.isoformat()}:{record.status}"
            ),
        )

    await db.commit()
    return CoverageOut(
        attendance=AttendanceOut.model_validate(record),
        coverage_url=coverage_url,
        coverage_payload=coverage_payload,
    )


@router.post("/check-in", response_model=AttendanceOut)
async def check_in(
    payload: AttendanceCheckInRequest,
    request: Request,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> AttendanceOut:
    employee = _require_employee(principal)
    if not employee.is_trusted:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SIN_CHECKIN_APP",
        )
    limiter = get_rate_limiter(request)
    await enforce_rate_limit(limiter, f"attendance:checkin:ip:{client_ip(request)}")

    work_date = await _business_work_date(
        db, principal.business_id, payload.work_date
    )
    record = await db.scalar(
        select(Attendance)
        .where(
            Attendance.business_id == principal.business_id,
            Attendance.employee_id == employee.id,
            Attendance.work_date == work_date,
        )
        .with_for_update()
    )
    if record is None:
        record = Attendance(
            business_id=principal.business_id,
            employee_id=employee.id,
            stall_id=employee.default_stall_id,
            work_date=work_date,
            status="present",
        )
        db.add(record)
        await db.flush()

    if record.checked_in_at is None:
        record.checked_in_at = datetime.now(UTC)
        await notify(
            db,
            business_id=principal.business_id,
            trigger="checkin",
            title=f"{employee.nickname} llegó",
            body=f"{employee.nickname} registró su llegada el {work_date.isoformat()}.",
            payload={
                "employee_id": str(employee.id),
                "work_date": work_date.isoformat(),
                "stall_id": str(record.stall_id) if record.stall_id else None,
            },
            dedupe_key=f"checkin:{employee.id}:{work_date.isoformat()}",
        )

    await db.commit()
    return AttendanceOut.model_validate(record)


@router.get("", response_model=AttendanceListResponse)
async def list_attendance(
    work_date: date | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> AttendanceListResponse:
    query = select(Attendance).where(
        Attendance.business_id == principal.business_id
    )
    if principal.role == "employee":
        if principal.employee is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="EMPLEADO_NO_VINCULADO",
            )
        query = query.where(Attendance.employee_id == principal.employee.id)
    elif employee_id is not None:
        query = query.where(Attendance.employee_id == employee_id)
    if work_date is not None:
        query = query.where(Attendance.work_date == work_date)

    records = (
        await db.scalars(query.order_by(Attendance.work_date.desc(), Attendance.id))
    ).all()
    return AttendanceListResponse(
        items=[AttendanceOut.model_validate(record) for record in records]
    )


@router.post("/{attendance_id}/cover", response_model=AttendanceOut)
async def cover_attendance(
    attendance_id: uuid.UUID,
    payload: AttendanceCoverRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> AttendanceOut:
    record = await _get_attendance_or_404(
        db, principal.business_id, attendance_id
    )
    if record.status != "absent":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="COBERTURA_NO_APLICA",
        )
    coverer = await db.scalar(
        select(Employee).where(
            Employee.id == payload.covered_by_employee_id,
            Employee.business_id == principal.business_id,
            Employee.status == "active",
        )
    )
    if coverer is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="EMPLEADO_NO_ENCONTRADO",
        )

    record.status = "covered"
    record.covered_by_employee_id = coverer.id
    await db.commit()
    return AttendanceOut.model_validate(record)


@router.post("/reminders")
async def run_attendance_reminders(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    secret = get_settings().attendance_cron_secret
    provided = request.headers.get("x-cron-secret") or ""
    if not secret or provided != secret:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CRON_NO_AUTORIZADO")
    reminded = await send_untrusted_reminders(db)
    missing = await notify_missing_replies(db)
    return {"reminded": reminded, "missing": missing}
