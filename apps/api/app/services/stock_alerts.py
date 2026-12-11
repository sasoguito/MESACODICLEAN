from __future__ import annotations

import uuid
from datetime import date

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.business_time import DEFAULT_TZ, local_day
from app.services.notifications import notify

__all__ = ["DEFAULT_TZ", "local_day", "notify_sold_out"]


async def notify_sold_out(
    db: AsyncSession,
    *,
    business_id: uuid.UUID,
    stall_id: uuid.UUID,
    stall_name: str,
    product_id: uuid.UUID,
    product_name: str,
    remaining: int,
    day: date,
) -> None:
    if remaining < 0:
        return
    if remaining == 0:
        await notify(
            db,
            business_id=business_id,
            trigger="product_sold_out",
            title=f"Se acabaron {product_name}",
            body=f"Se acabaron {product_name} en {stall_name}.",
            payload={
                "product_id": str(product_id),
                "product_name": product_name,
                "stall_id": str(stall_id),
                "stall_name": stall_name,
                "day": day.isoformat(),
            },
            dedupe_key=f"product_sold_out:{product_id}:{stall_id}:{day.isoformat()}",
            whatsapp=True,
        )
        return
    if remaining > 5:
        return
    await notify(
        db,
        business_id=business_id,
        trigger="stock_low",
        title=f"Quedan {remaining} de {product_name}",
        body=f"Quedan {remaining} piezas de {product_name} en {stall_name}.",
        payload={
            "product_id": str(product_id),
            "product_name": product_name,
            "stall_id": str(stall_id),
            "stall_name": stall_name,
            "remaining": remaining,
            "day": day.isoformat(),
        },
        dedupe_key=f"stock_low:{product_id}:{stall_id}:{day.isoformat()}",
        whatsapp=True,
    )
