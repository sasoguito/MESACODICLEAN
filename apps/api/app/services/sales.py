from __future__ import annotations

import hashlib
import json
import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import Principal
from app.api.v1.access import (
    enforce_employee_permission,
    enforce_employee_stall,
    get_stall_or_404,
)
from app.models.business import Business
from app.models.credit import Credit
from app.models.day_session import DaySession
from app.models.inventory_movement import InventoryMovement
from app.models.product import Product
from app.models.sale import Sale, SaleItem
from app.models.sale_return import SaleReturn
from app.models.stock_level import StockLevel
from app.schemas.sale import SaleCreateRequest, SaleReturnRequest
from app.services.stock_alerts import local_day, notify_sold_out


def _request_hash(payload: SaleCreateRequest) -> str:
    items = [
        {
            "product_id": str(item.product_id),
            "quantity": item.quantity,
        }
        for item in sorted(
            payload.items,
            key=lambda item: str(item.product_id),
        )
    ]
    credit = None
    if payload.credit is not None:
        credit = {
            "customer_name": payload.credit.customer_name,
            "due_date": payload.credit.due_date.isoformat(),
            "note": payload.credit.note,
            "customer_phone": payload.credit.customer_phone,
        }
    canonical = {
        "payment_method": payload.payment_method,
        "stall_id": str(payload.stall_id),
        "day_session_id": str(payload.day_session_id),
        "items": items,
        "amount_received_cents": payload.amount_received_cents,
        "credit": credit,
        "client_created_at": (
            payload.client_created_at.isoformat()
            if payload.client_created_at is not None
            else None
        ),
    }
    encoded = json.dumps(
        canonical,
        sort_keys=True,
        separators=(",", ":"),
    ).encode()
    return hashlib.sha256(encoded).hexdigest()


def _comparable_datetime(value: datetime, reference: datetime) -> datetime:
    if reference.tzinfo is None and value.tzinfo is not None:
        return value.astimezone(UTC).replace(tzinfo=None)
    if reference.tzinfo is not None and value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _validate_offline_session_time(
    session: DaySession,
    client_created_at: datetime | None,
) -> None:
    if client_created_at is None:
        raise HTTPException(
            status_code=422,
            detail="CLIENT_CREATED_AT_REQUERIDO",
        )
    if session.status == "closed" and session.closed_at is not None:
        if (
            _comparable_datetime(client_created_at, session.closed_at)
            > session.closed_at
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="FUERA_DE_SESION",
            )


async def _find_sale_by_key(
    db: AsyncSession,
    business_id: uuid.UUID,
    idempotency_key: str,
) -> Sale | None:
    return await db.scalar(
        select(Sale)
        .options(selectinload(Sale.items))
        .where(
            Sale.business_id == business_id,
            Sale.idempotency_key == idempotency_key,
        )
    )


async def create_cash_sale(
    db: AsyncSession,
    principal: Principal,
    payload: SaleCreateRequest,
    *,
    force_offline: bool | None = None,
) -> tuple[Sale, bool]:
    offline = payload.offline if force_offline is None else force_offline
    if payload.payment_method == "codi":
        raise HTTPException(
            status_code=422,
            detail="METODO_CODI_USA_INTENT",
        )
    if offline and payload.client_created_at is None:
        raise HTTPException(
            status_code=422,
            detail="CLIENT_CREATED_AT_REQUERIDO",
        )
    payment_method = payload.payment_method
    request_hash = _request_hash(payload)

    business = await db.scalar(
        select(Business)
        .where(Business.id == principal.business_id)
        .with_for_update()
    )
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )

    existing = await _find_sale_by_key(
        db,
        principal.business_id,
        payload.idempotency_key,
    )
    if existing is not None:
        enforce_employee_stall(principal, existing.stall_id)
        enforce_employee_permission(principal, "can_sell", "SIN_PERMISO_VENTA")
        if (
            existing.payment_method != payment_method
            or existing.request_hash != request_hash
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="IDEMPOTENCIA_CONFLICTO",
            )
        return existing, False

    session = await db.scalar(
        select(DaySession)
        .where(
            DaySession.id == payload.day_session_id,
            DaySession.business_id == principal.business_id,
            DaySession.stall_id == payload.stall_id,
        )
        .with_for_update()
    )
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="SESION_NO_ENCONTRADA",
        )

    enforce_employee_stall(principal, session.stall_id)
    enforce_employee_permission(principal, "can_sell", "SIN_PERMISO_VENTA")

    if offline:
        _validate_offline_session_time(session, payload.client_created_at)
        stall = await get_stall_or_404(
            db,
            principal.business_id,
            session.stall_id,
        )
    else:
        if session.status != "open":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="SESION_CERRADA",
            )
        stall = await get_stall_or_404(
            db,
            principal.business_id,
            session.stall_id,
            require_active=True,
        )

    product_ids = [item.product_id for item in payload.items]
    products = (
        await db.scalars(
            select(Product).where(
                Product.business_id == principal.business_id,
                Product.id.in_(product_ids),
            )
        )
    ).all()
    products_by_id = {product.id: product for product in products}
    if len(products_by_id) != len(set(product_ids)):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PRODUCTO_NO_ENCONTRADO",
        )
    if not offline:
        for product in products:
            if product.archived_at is not None or not product.is_available:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="PRODUCTO_AGOTADO",
                )

    stock_rows = (
        await db.scalars(
            select(StockLevel)
            .where(
                StockLevel.business_id == principal.business_id,
                StockLevel.stall_id == session.stall_id,
                StockLevel.product_id.in_(product_ids),
            )
            .order_by(StockLevel.product_id)
            .with_for_update()
        )
    ).all()
    stock_by_product = {row.product_id: row for row in stock_rows}
    for item in payload.items:
        stock = stock_by_product.get(item.product_id)
        if stock is None or stock.quantity < item.quantity:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="STOCK_INSUFICIENTE",
            )

    total_cents = 0
    lines: list[tuple[Product, int, int]] = []
    for item in payload.items:
        product = products_by_id[item.product_id]
        line_total = product.price_cents * item.quantity
        total_cents += line_total
        lines.append((product, item.quantity, line_total))

    if payment_method == "credit":
        amount_received_cents = 0
        change_cents = 0
    else:
        if payload.amount_received_cents < total_cents:
            raise HTTPException(
                status_code=422,
                detail="PAGO_INSUFICIENTE",
            )
        amount_received_cents = payload.amount_received_cents
        change_cents = amount_received_cents - total_cents

    last_folio_number = await db.scalar(
        select(func.max(Sale.folio_number)).where(
            Sale.business_id == principal.business_id
        )
    )
    folio_number = (last_folio_number or 0) + 1
    folio = f"V-{folio_number:06d}"

    sale = Sale(
        business_id=principal.business_id,
        stall_id=session.stall_id,
        day_session_id=session.id,
        employee_id=principal.employee.id if principal.employee else None,
        created_by_user_id=principal.user.id,
        folio=folio,
        folio_number=folio_number,
        status="paid",
        payment_method=payment_method,
        subtotal_cents=total_cents,
        total_cents=total_cents,
        amount_received_cents=amount_received_cents,
        change_cents=change_cents,
        idempotency_key=payload.idempotency_key,
        request_hash=request_hash,
        is_offline=offline,
        client_created_at=payload.client_created_at,
    )
    for product, quantity, line_total in lines:
        sale.items.append(
            SaleItem(
                business_id=principal.business_id,
                product_id=product.id,
                product_name=product.name,
                unit_price_cents=product.price_cents,
                quantity=quantity,
                line_total_cents=line_total,
                returned_quantity=0,
            )
        )

    db.add(sale)
    await db.flush()

    if payment_method == "credit" and payload.credit is not None:
        db.add(
            Credit(
                business_id=principal.business_id,
                stall_id=session.stall_id,
                sale_id=sale.id,
                customer_name=payload.credit.customer_name,
                customer_phone=payload.credit.customer_phone,
                amount_cents=total_cents,
                due_date=payload.credit.due_date,
                note=payload.credit.note,
                status="pending",
            )
        )

    day = local_day(business.timezone)
    for product, quantity, _line_total in lines:
        stock = stock_by_product[product.id]
        stock.quantity -= quantity
        db.add(
            InventoryMovement(
                business_id=principal.business_id,
                stall_id=session.stall_id,
                product_id=product.id,
                movement_type="venta",
                quantity_delta=-quantity,
                note=f"Venta {folio}",
                sale_id=sale.id,
                created_by_user_id=principal.user.id,
            )
        )
        await notify_sold_out(
            db,
            business_id=principal.business_id,
            stall_id=session.stall_id,
            stall_name=stall.name,
            product_id=product.id,
            product_name=product.name,
            remaining=stock.quantity,
            day=day,
        )

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        replay = await _find_sale_by_key(
            db,
            principal.business_id,
            payload.idempotency_key,
        )
        if (
            replay is not None
            and replay.payment_method == payment_method
            and replay.request_hash == request_hash
        ):
            return replay, False
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="CONFLICTO_VENTA",
        ) from exc

    return sale, True


async def register_sale_return(
    db: AsyncSession,
    principal: Principal,
    sale_id: uuid.UUID,
    payload: SaleReturnRequest,
) -> SaleReturn:
    sale = await db.scalar(
        select(Sale)
        .where(
            Sale.id == sale_id,
            Sale.business_id == principal.business_id,
        )
        .with_for_update()
    )
    if sale is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="VENTA_NO_ENCONTRADA",
        )

    enforce_employee_stall(principal, sale.stall_id)
    enforce_employee_permission(principal, "can_sell", "SIN_PERMISO_VENTA")

    if sale.status != "paid":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="VENTA_NO_PAGADA",
        )

    session = await db.scalar(
        select(DaySession)
        .where(
            DaySession.business_id == principal.business_id,
            DaySession.stall_id == sale.stall_id,
            DaySession.status == "open",
        )
        .with_for_update()
    )
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="SIN_SESION_ABIERTA",
        )

    item = await db.scalar(
        select(SaleItem)
        .where(
            SaleItem.id == payload.sale_item_id,
            SaleItem.sale_id == sale.id,
            SaleItem.business_id == principal.business_id,
        )
        .with_for_update()
    )
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="ITEM_NO_ENCONTRADO",
        )

    remaining = item.quantity - item.returned_quantity
    if payload.quantity > remaining:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="CANTIDAD_DEVOLUCION_EXCEDE",
        )

    refund_cents = item.unit_price_cents * payload.quantity
    item.returned_quantity += payload.quantity

    if payload.restock:
        if item.product_id is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="PRODUCTO_NO_DISPONIBLE",
            )
        stock = await db.scalar(
            select(StockLevel)
            .where(
                StockLevel.business_id == principal.business_id,
                StockLevel.stall_id == sale.stall_id,
                StockLevel.product_id == item.product_id,
            )
            .with_for_update()
        )
        if stock is None:
            stock = StockLevel(
                business_id=principal.business_id,
                stall_id=sale.stall_id,
                product_id=item.product_id,
                quantity=0,
            )
            db.add(stock)
            await db.flush()
        stock.quantity += payload.quantity
        db.add(
            InventoryMovement(
                business_id=principal.business_id,
                stall_id=sale.stall_id,
                product_id=item.product_id,
                movement_type="devolucion",
                quantity_delta=payload.quantity,
                reason=payload.reason,
                note=f"Devolución {sale.folio}",
                sale_id=sale.id,
                created_by_user_id=principal.user.id,
            )
        )

    sale_return = SaleReturn(
        business_id=principal.business_id,
        sale_id=sale.id,
        sale_item_id=item.id,
        product_id=item.product_id,
        stall_id=sale.stall_id,
        quantity=payload.quantity,
        refund_cents=refund_cents,
        reason=payload.reason,
        restocked=payload.restock,
        created_by_user_id=principal.user.id,
    )
    db.add(sale_return)
    await db.commit()
    return sale_return
