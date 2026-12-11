from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import decrypt_secret
from app.models.attendance import Attendance
from app.models.business import Business
from app.models.employee import Employee
from app.services.notifications import notify
from app.services.reports import send_afternoon_summary
from app.services.stock_alerts import local_day
from app.services.whatsapp import WhatsAppError, send_whatsapp_text

logger = logging.getLogger("mesa.attendance")

_REPLY_STATUS = {"1": "present", "2": "absent", "3": "late"}

REMINDER_TEXT = "¿Vas a ir? 1=Sí voy, 2=No voy, 3=Voy tarde"


def _phone_tail(value: str | None) -> str:
    digits = "".join(ch for ch in (value or "") if ch.isdigit())
    return digits[-10:]


async def apply_whatsapp_reply(db: AsyncSession, sender: str, body: str) -> str:
    """Record 1/2/3. The owner is told only when the answer is 2 (not going)."""
    choice = body.strip()[:1]
    status_name = _REPLY_STATUS.get(choice)
    if status_name is None:
        return "ignored"
    tail = _phone_tail(sender)
    if len(tail) < 10:
        return "ignored"
    employees = (await db.scalars(select(Employee).where(Employee.status == "active"))).all()
    employee = None
    for candidate in employees:
        stored = decrypt_secret(candidate.whatsapp_number) or candidate.phone
        if _phone_tail(stored) == tail:
            employee = candidate
            break
    if employee is None or employee.is_trusted:
        return "ignored"
    business = await db.get(Business, employee.business_id)
    if business is None:
        return "ignored"
    today = local_day(business.timezone)
    hour = datetime.now(UTC).hour
    work_date = today if hour < 20 else today + timedelta(days=1)
    record = await db.scalar(
        select(Attendance).where(
            Attendance.employee_id == employee.id,
            Attendance.work_date == work_date,
        )
    )
    if record is None:
        record = Attendance(
            business_id=business.id,
            employee_id=employee.id,
            stall_id=employee.default_stall_id,
            work_date=work_date,
            status=status_name,
        )
        db.add(record)
    else:
        record.status = status_name
    await db.flush()
    if status_name != "absent":
        await db.commit()
        return "ok"
    owner_phone = decrypt_secret(business.whatsapp_number) or business.owner_phone
    await notify(
        db,
        business_id=business.id,
        trigger="employee_no_go",
        title=f"{employee.nickname} no va",
        body=f"{employee.nickname} no va el {work_date.isoformat()}.",
        payload={
            "employee_id": str(employee.id),
            "work_date": work_date.isoformat(),
            "reason": "whatsapp",
        },
        dedupe_key=f"employee_no_go:{employee.id}:{work_date.isoformat()}",
        whatsapp=True,
    )
    try:
        await send_whatsapp_text(
            owner_phone,
            f"{employee.nickname} no va el {work_date.isoformat()}.",
        )
    except WhatsAppError:
        logger.warning("no se avisó al dueño de %s", business.id)
    await db.commit()
    return "ok"


async def send_untrusted_reminders(db: AsyncSession) -> int:
    """Ask untrusted employees, one day ahead, if they are coming. Trusted ones are skipped."""
    sent = 0
    businesses = (await db.scalars(select(Business))).all()
    for business in businesses:
        tomorrow = local_day(business.timezone) + timedelta(days=1)
        employees = (
            await db.scalars(
                select(Employee).where(
                    Employee.business_id == business.id,
                    Employee.status == "active",
                    Employee.is_trusted.is_(False),
                )
            )
        ).all()
        for employee in employees:
            phone = decrypt_secret(employee.whatsapp_number) or employee.phone
            rows = await notify(
                db,
                business_id=business.id,
                trigger="attendance_untrusted",
                title=f"Recordatorio para {employee.nickname}",
                body=REMINDER_TEXT,
                payload={
                    "employee_id": str(employee.id),
                    "work_date": tomorrow.isoformat(),
                },
                dedupe_key=f"attendance_untrusted:{employee.id}:{tomorrow.isoformat()}",
                whatsapp=True,
            )
            if not rows:
                continue
            try:
                await send_whatsapp_text(phone, REMINDER_TEXT)
            except WhatsAppError:
                logger.warning("no se pudo avisar a %s", employee.id)
            sent += 1
    await db.commit()
    return sent


async def notify_missing_replies(db: AsyncSession) -> int:
    """Tell the owner only when an untrusted employee never answered yesterday's reminder."""
    notified = 0
    businesses = (await db.scalars(select(Business))).all()
    for business in businesses:
        yesterday = local_day(business.timezone) - timedelta(days=1)
        employees = (
            await db.scalars(
                select(Employee).where(
                    Employee.business_id == business.id,
                    Employee.status == "active",
                    Employee.is_trusted.is_(False),
                )
            )
        ).all()
        owner_phone = decrypt_secret(business.whatsapp_number) or business.owner_phone
        for employee in employees:
            attendance = await db.scalar(
                select(Attendance.id).where(
                    Attendance.employee_id == employee.id,
                    Attendance.work_date == yesterday,
                )
            )
            if attendance is not None:
                continue
            rows = await notify(
                db,
                business_id=business.id,
                trigger="employee_no_go",
                title=f"{employee.nickname} no confirmó",
                body=(
                    f"{employee.nickname} no respondió si va el {yesterday.isoformat()}."
                ),
                payload={
                    "employee_id": str(employee.id),
                    "work_date": yesterday.isoformat(),
                    "reason": "sin_respuesta",
                },
                dedupe_key=f"employee_no_go:{employee.id}:{yesterday.isoformat()}:silence",
                whatsapp=True,
            )
            if not rows:
                continue
            try:
                await send_whatsapp_text(
                    owner_phone,
                    f"{employee.nickname} no respondió si va el {yesterday.isoformat()}.",
                )
            except WhatsAppError:
                logger.warning("no se avisó al dueño de %s", business.id)
            notified += 1
        await send_afternoon_summary(db, business, local_day(business.timezone))
    await db.commit()
    return notified
