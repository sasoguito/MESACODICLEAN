import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel

from app.schemas.common import ORMModel


class NotificationOut(ORMModel):
    id: uuid.UUID
    business_id: uuid.UUID
    trigger: str
    channel: str
    title: str
    body: str
    payload: dict[str, Any] | None
    status: str
    attempts: int
    read_at: datetime | None
    created_at: datetime


class NotificationListResponse(BaseModel):
    items: list[NotificationOut]
