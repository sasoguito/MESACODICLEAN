import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification

WHATSAPP_TRIGGERS = frozenset(
    {
        "daily_report",
        "codi_reconciled",
        "codi_not_received",
        "employee_no_go",
        "product_sold_out",
        "stock_low",
        "attendance_untrusted",
        "afternoon_summary",
    }
)

ALL_TRIGGERS = WHATSAPP_TRIGGERS | {
    "attendance",
    "checkin",
    "cash_cut",
}


class NotificationTriggerError(ValueError):
    pass


async def notify(
    db: AsyncSession,
    *,
    business_id: uuid.UUID,
    trigger: str,
    title: str,
    body: str,
    payload: dict[str, Any] | None = None,
    dedupe_key: str,
    whatsapp: bool = False,
) -> list[Notification]:
    if trigger not in ALL_TRIGGERS:
        raise NotificationTriggerError(f"Trigger no permitido: {trigger}")

    existing = await db.scalar(
        select(Notification.id).where(Notification.dedupe_key == dedupe_key)
    )
    if existing is not None:
        return []

    rows = [
        Notification(
            business_id=business_id,
            trigger=trigger,
            channel="inbox",
            title=title,
            body=body,
            payload=payload,
            dedupe_key=dedupe_key,
        )
    ]
    if whatsapp and trigger in WHATSAPP_TRIGGERS:
        rows.append(
            Notification(
                business_id=business_id,
                trigger=trigger,
                channel="whatsapp",
                title=title,
                body=body,
                payload=payload,
                dedupe_key=f"{dedupe_key}|whatsapp",
            )
        )
    db.add_all(rows)
    await db.flush()
    return rows
