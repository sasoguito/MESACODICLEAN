import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal
from app.core.db import get_db
from app.models.notification import Notification
from app.schemas.notification import NotificationListResponse, NotificationOut

router = APIRouter()


@router.get("", response_model=NotificationListResponse)
async def list_notifications(
    channel: str | None = Query(default=None),
    unread_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=100),
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> NotificationListResponse:
    query = select(Notification).where(
        Notification.business_id == principal.business_id
    )
    if principal.role == "employee":
        query = query.where(Notification.channel == "inbox")
    elif channel is not None:
        query = query.where(Notification.channel == channel)
    if unread_only:
        query = query.where(Notification.read_at.is_(None))

    rows = (
        await db.scalars(
            query.order_by(Notification.created_at.desc()).limit(limit)
        )
    ).all()
    return NotificationListResponse(
        items=[NotificationOut.model_validate(row) for row in rows]
    )


@router.post("/{notification_id}/read", response_model=NotificationOut)
async def mark_notification_read(
    notification_id: uuid.UUID,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> NotificationOut:
    row = await db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.business_id == principal.business_id,
        )
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NOTIFICACION_NO_ENCONTRADA",
        )
    if row.read_at is None:
        row.read_at = datetime.now(UTC)
        if row.channel == "inbox":
            row.status = "read"
        await db.commit()
    return NotificationOut.model_validate(row)
