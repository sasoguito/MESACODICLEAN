from __future__ import annotations

import hashlib
import json
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, NoReturn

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
from app.core.config import get_settings
from app.core.crypto import decrypt_secret, encrypt_secret
from app.core.money import pesos_to_cents
from app.models.business import Business
from app.models.day_session import DaySession
from app.models.inventory_movement import InventoryMovement
from app.models.payment_intent import PaymentIntent
from app.models.pey_integration import PeyIntegration
from app.models.product import Product
from app.models.sale import Sale, SaleItem
from app.models.stall import Stall
from app.models.stock_level import StockLevel
from app.models.webhook_event import WebhookEvent
from app.schemas.payment import CodiIntentCreateRequest
from app.schemas.pey import PeyBankAccountRequest
from app.services.notifications import notify
from app.services.pey_client import (
    PeyClient,
    PeyError,
    get_pey_client,
    stringify_metadata,
)
from app.services.stock_alerts import local_day, notify_sold_out

VERIFICATION_AMOUNT_CENTS = 1
QR_EXPIRATION_MIN = 360
QR_EXPIRATION_MAX = 600
CODI_PAYMENT_EVENTS = frozenset(
    {"codi.qr.payment_received", "codi.pn.payment_received"}
)


def clamp_qr_expiration(seconds: int | float | None) -> int:
    """Pey requires QR expiration in [360, 600]; never send 0."""
    try:
        value = int(seconds) if seconds is not None else QR_EXPIRATION_MIN
    except (TypeError, ValueError):
        value = QR_EXPIRATION_MIN
    if value <= 0:
        value = QR_EXPIRATION_MIN
    return max(QR_EXPIRATION_MIN, min(QR_EXPIRATION_MAX, value))


def _now() -> datetime:
    return datetime.now(UTC)


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _raise_pey_error(exc: PeyError) -> NoReturn:
    detail = "PEY_NO_DISPONIBLE" if exc.status_code == 0 else "PEY_RECHAZO"
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=detail,
    ) from exc


def _codi_request_hash(payload: CodiIntentCreateRequest) -> str:
    items = [
        {
            "product_id": str(item.product_id),
            "quantity": item.quantity,
        }
        for item in sorted(
            payload.items or [],
            key=lambda item: str(item.product_id),
        )
    ]
    canonical = {
        "payment_method": "codi",
        "stall_id": str(payload.stall_id),
        "day_session_id": str(payload.day_session_id),
        "items": items,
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


async def get_integration(
    db: AsyncSession,
    business_id: uuid.UUID,
) -> PeyIntegration | None:
    return await db.scalar(
        select(PeyIntegration).where(PeyIntegration.business_id == business_id)
    )


async def get_or_create_integration(
    db: AsyncSession,
    business_id: uuid.UUID,
) -> PeyIntegration:
    integration = await get_integration(db, business_id)
    if integration is not None:
        return integration

    integration = PeyIntegration(
        business_id=business_id,
        webhook_token=secrets.token_urlsafe(32),
    )
    db.add(integration)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        integration = await get_integration(db, business_id)
        if integration is None:
            raise
    return integration


def _reset_bank_link(integration: PeyIntegration) -> None:
    integration.bank_account_id = None
    integration.clabe_enc = None
    integration.clabe_last4 = None
    integration.account_holder = None
    integration.bank_entity = None
    integration.tax_id = None
    integration.codi_status = None
    integration.codi_error = None
    integration.linked_at = None
    integration.test_paid_at = None


async def save_api_key(
    db: AsyncSession,
    business_id: uuid.UUID,
    api_key: str,
) -> PeyIntegration:
    integration = await get_or_create_integration(db, business_id)
    if decrypt_secret(integration.api_key_enc) != api_key:
        integration.pey_api_key_id = None
        _reset_bank_link(integration)
    integration.api_key_enc = encrypt_secret(api_key)
    integration.api_key_last4 = api_key[-4:]
    await db.commit()
    return integration


async def save_webhook_secret(
    db: AsyncSession,
    business_id: uuid.UUID,
    webhook_secret: str,
) -> PeyIntegration:
    integration = await get_or_create_integration(db, business_id)
    integration.webhook_secret_enc = encrypt_secret(webhook_secret)
    await db.commit()
    return integration


async def register_bank_account(
    db: AsyncSession,
    business_id: uuid.UUID,
    payload: PeyBankAccountRequest,
    client: PeyClient,
) -> PeyIntegration:
    integration = await get_or_create_integration(db, business_id)
    api_key = decrypt_secret(integration.api_key_enc)
    if api_key is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PEY_API_KEY_REQUERIDA",
        )
    try:
        account = await client.register_bank_account(
            api_key=api_key,
            alias=payload.alias,
            name=payload.name,
            clabe=payload.clabe,
            entity=payload.entity,
            tax_id=payload.tax_id,
        )
    except PeyError as exc:
        _raise_pey_error(exc)

    integration.bank_account_id = account.id
    integration.clabe_enc = encrypt_secret(payload.clabe)
    integration.clabe_last4 = payload.clabe[-4:]
    integration.account_holder = payload.name
    integration.bank_entity = payload.entity
    integration.tax_id = payload.tax_id
    integration.codi_status = account.codi_status.upper()
    integration.codi_error = account.error_message
    integration.linked_at = None
    integration.test_paid_at = None
    await db.commit()
    return integration


async def refresh_bank_account(
    db: AsyncSession,
    business_id: uuid.UUID,
    client: PeyClient,
) -> PeyIntegration:
    integration = await get_or_create_integration(db, business_id)
    api_key = decrypt_secret(integration.api_key_enc)
    if api_key is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PEY_API_KEY_REQUERIDA",
        )
    if not integration.bank_account_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="CLABE_NO_REGISTRADA",
        )
    try:
        account = await client.get_bank_account(
            api_key=api_key,
            bank_account_id=integration.bank_account_id,
        )
    except PeyError as exc:
        _raise_pey_error(exc)

    integration.codi_status = account.codi_status.upper()
    integration.codi_error = account.error_message
    await db.commit()
    return integration


async def delete_integration(
    db: AsyncSession,
    business_id: uuid.UUID,
) -> None:
    integration = await get_integration(db, business_id)
    if integration is None:
        return
    await db.delete(integration)
    await db.commit()


def _require_linked(integration: PeyIntegration | None) -> str:
    if integration is None or not integration.api_key_enc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PEY_NO_CONFIGURADO",
        )
    api_key = decrypt_secret(integration.api_key_enc)
    if api_key is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PEY_NO_CONFIGURADO",
        )
    if integration.linked_at is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PEY_NO_VINCULADO",
        )
    return api_key


def _require_active_clabe(integration: PeyIntegration) -> None:
    if (integration.codi_status or "").upper() != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="CLABE_NO_ACTIVA",
        )


async def _allocate_folio(db: AsyncSession, business_id: uuid.UUID) -> tuple[str, int]:
    last_folio_number = await db.scalar(
        select(func.max(Sale.folio_number)).where(Sale.business_id == business_id)
    )
    folio_number = (last_folio_number or 0) + 1
    return f"V-{folio_number:06d}", folio_number


async def _allocate_num_ref(db: AsyncSession, business_id: uuid.UUID) -> str:
    for _ in range(30):
        candidate = f"{secrets.randbelow(1_000_000):06d}"
        exists = await db.scalar(
            select(PaymentIntent.id).where(
                PaymentIntent.business_id == business_id,
                PaymentIntent.num_ref == candidate,
            )
        )
        if exists is None:
            return candidate
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="SIN_REFERENCIAS_DISPONIBLES",
    )


def _qr_bank_account_id(integration: PeyIntegration) -> str | None:
    if (integration.codi_status or "").upper() == "ACTIVE":
        return integration.bank_account_id
    return None


async def _new_intent_for_sale(
    db: AsyncSession,
    *,
    business_id: uuid.UUID,
    sale: Sale,
    integration: PeyIntegration,
    api_key: str,
    client: PeyClient,
    created_by_user_id: uuid.UUID,
) -> PaymentIntent:
    _require_active_clabe(integration)
    num_ref = await _allocate_num_ref(db, business_id)
    settings = get_settings()
    expiration = clamp_qr_expiration(settings.pey_qr_expiration_seconds)
    try:
        qr = await client.create_codi_qr(
            api_key=api_key,
            amount_cents=sale.total_cents,
            concept=f"Venta {sale.folio}"[:40],
            num_ref=num_ref,
            expiration_seconds=expiration,
            bank_account_id=_qr_bank_account_id(integration),
            metadata={"sale_id": str(sale.id), "folio": str(sale.folio)},
            generate_image=False,
        )
    except PeyError as exc:
        _raise_pey_error(exc)
        raise

    intent = PaymentIntent(
        business_id=business_id,
        sale_id=sale.id,
        sale=sale,
        purpose="sale",
        method="codi",
        status="awaiting",
        amount_cents=sale.total_cents,
        provider_qr_id=qr.id,
        qr_string=qr.qr_string,
        qr_image_base64=qr.qr_image_base64,
        num_ref=num_ref,
        expires_at=_now() + timedelta(seconds=expiration),
        created_by_user_id=created_by_user_id,
    )
    db.add(intent)
    await db.commit()
    return intent


async def _intent_for_existing_sale(
    db: AsyncSession,
    principal: Principal,
    sale_id: uuid.UUID,
    client: PeyClient,
) -> tuple[Sale, PaymentIntent, bool]:
    sale = await db.scalar(
        select(Sale)
        .options(selectinload(Sale.items))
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
    if sale.payment_method != "codi":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="METODO_PAGO_INCORRECTO",
        )

    existing_intent = await db.scalar(
        select(PaymentIntent)
        .options(selectinload(PaymentIntent.sale))
        .where(
            PaymentIntent.business_id == principal.business_id,
            PaymentIntent.sale_id == sale.id,
        )
    )
    if existing_intent is not None:
        return sale, existing_intent, False

    if sale.status == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="VENTA_CANCELADA",
        )
    if sale.status == "paid":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="VENTA_YA_PAGADA",
        )

    integration = await get_integration(db, principal.business_id)
    api_key = _require_linked(integration)
    assert integration is not None
    intent = await _new_intent_for_sale(
        db,
        business_id=principal.business_id,
        sale=sale,
        integration=integration,
        api_key=api_key,
        client=client,
        created_by_user_id=principal.user.id,
    )
    return sale, intent, True


async def _intent_for_cart(
    db: AsyncSession,
    principal: Principal,
    payload: CodiIntentCreateRequest,
    client: PeyClient,
) -> tuple[Sale, PaymentIntent, bool]:
    request_hash = _codi_request_hash(payload)
    assert payload.idempotency_key is not None
    assert payload.stall_id is not None
    assert payload.day_session_id is not None
    assert payload.items is not None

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

    existing = await db.scalar(
        select(Sale)
        .options(selectinload(Sale.items))
        .where(
            Sale.business_id == principal.business_id,
            Sale.idempotency_key == payload.idempotency_key,
        )
    )
    if existing is not None:
        enforce_employee_stall(principal, existing.stall_id)
        enforce_employee_permission(principal, "can_sell", "SIN_PERMISO_VENTA")
        if (
            existing.payment_method != "codi"
            or existing.request_hash != request_hash
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="IDEMPOTENCIA_CONFLICTO",
            )
        existing_intent = await db.scalar(
            select(PaymentIntent)
            .options(selectinload(PaymentIntent.sale))
            .where(
                PaymentIntent.business_id == principal.business_id,
                PaymentIntent.sale_id == existing.id,
            )
        )
        if existing_intent is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="INTENTO_NO_ENCONTRADO",
            )
        return existing, existing_intent, False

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
    if session.status != "open":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="SESION_CERRADA",
        )
    await get_stall_or_404(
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

    integration = await get_integration(db, principal.business_id)
    api_key = _require_linked(integration)
    assert integration is not None
    _require_active_clabe(integration)

    folio, folio_number = await _allocate_folio(db, principal.business_id)
    num_ref = await _allocate_num_ref(db, principal.business_id)
    settings = get_settings()
    expiration = clamp_qr_expiration(settings.pey_qr_expiration_seconds)

    sale = Sale(
        business_id=principal.business_id,
        stall_id=session.stall_id,
        day_session_id=session.id,
        employee_id=principal.employee.id if principal.employee else None,
        created_by_user_id=principal.user.id,
        folio=folio,
        folio_number=folio_number,
        status="pending",
        payment_method="codi",
        subtotal_cents=total_cents,
        total_cents=total_cents,
        amount_received_cents=total_cents,
        change_cents=0,
        idempotency_key=payload.idempotency_key,
        request_hash=request_hash,
        is_offline=False,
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

    try:
        qr = await client.create_codi_qr(
            api_key=api_key,
            amount_cents=total_cents,
            concept=f"Venta {folio}"[:40],
            num_ref=num_ref,
            expiration_seconds=expiration,
            bank_account_id=_qr_bank_account_id(integration),
            metadata={"sale_id": str(sale.id), "folio": str(folio)},
            generate_image=False,
        )
    except PeyError as exc:
        _raise_pey_error(exc)
        raise

    intent = PaymentIntent(
        business_id=principal.business_id,
        sale_id=sale.id,
        sale=sale,
        purpose="sale",
        method="codi",
        status="awaiting",
        amount_cents=total_cents,
        provider_qr_id=qr.id,
        qr_string=qr.qr_string,
        qr_image_base64=qr.qr_image_base64,
        num_ref=num_ref,
        expires_at=_now() + timedelta(seconds=expiration),
        created_by_user_id=principal.user.id,
    )
    db.add(intent)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        replay = await db.scalar(
            select(Sale)
            .options(selectinload(Sale.items))
            .where(
                Sale.business_id == principal.business_id,
                Sale.idempotency_key == payload.idempotency_key,
            )
        )
        if (
            replay is not None
            and replay.payment_method == "codi"
            and replay.request_hash == request_hash
        ):
            replay_intent = await db.scalar(
                select(PaymentIntent)
                .options(selectinload(PaymentIntent.sale))
                .where(
                    PaymentIntent.business_id == principal.business_id,
                    PaymentIntent.sale_id == replay.id,
                )
            )
            if replay_intent is not None:
                return replay, replay_intent, False
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="CONFLICTO_VENTA",
        ) from exc

    return sale, intent, True


async def create_codi_intent(
    db: AsyncSession,
    principal: Principal,
    payload: CodiIntentCreateRequest,
    client: PeyClient,
) -> tuple[Sale | None, PaymentIntent, bool]:
    if payload.sale_id is not None:
        sale, intent, created = await _intent_for_existing_sale(
            db,
            principal,
            payload.sale_id,
            client,
        )
        return sale, intent, created
    sale, intent, created = await _intent_for_cart(db, principal, payload, client)
    return sale, intent, created


async def get_intent_for_principal(
    db: AsyncSession,
    principal: Principal,
    intent_id: uuid.UUID,
) -> PaymentIntent:
    intent = await db.scalar(
        select(PaymentIntent)
        .options(selectinload(PaymentIntent.sale))
        .where(
            PaymentIntent.id == intent_id,
            PaymentIntent.business_id == principal.business_id,
        )
    )
    if intent is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="INTENTO_NO_ENCONTRADO",
        )
    if intent.sale is not None:
        enforce_employee_stall(principal, intent.sale.stall_id)
    elif principal.role == "employee":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SOLO_DUENO",
        )
    return intent


def _should_poll(intent: PaymentIntent) -> bool:
    if intent.status == "paid":
        return False
    settings = get_settings()
    last_checked = _aware(intent.last_checked_at)
    if last_checked is None:
        return True
    elapsed = (_now() - last_checked).total_seconds()
    return elapsed >= settings.pey_poll_interval_seconds


async def poll_intent(
    db: AsyncSession,
    principal: Principal,
    intent_id: uuid.UUID,
    client: PeyClient,
    *,
    force: bool = False,
) -> PaymentIntent:
    intent = await get_intent_for_principal(db, principal, intent_id)
    if intent.status == "paid" or (not force and not _should_poll(intent)):
        return intent

    integration = await get_integration(db, principal.business_id)
    if integration is None or not integration.api_key_enc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PEY_NO_CONFIGURADO",
        )
    api_key = decrypt_secret(integration.api_key_enc)
    if api_key is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PEY_NO_CONFIGURADO",
        )

    try:
        transactions = await client.list_codi_qr_transactions(
            api_key=api_key,
            qr_id=intent.provider_qr_id,
        )
    except PeyError as exc:
        _raise_pey_error(exc)
        raise

    paid_transactions = [
        transaction
        for transaction in transactions
        if transaction.status.upper() == "PAID"
    ]
    for transaction in paid_transactions:
        await _apply_payment(
            db,
            integration=integration,
            intent=intent,
            provider_transaction_id=transaction.id,
            amount_cents=transaction.amount_cents,
            source="poll",
            payload=transaction.payload,
            event_type="codi.qr.payment_received",
            paid_at=(
                datetime.fromtimestamp(transaction.date_paid, UTC)
                if transaction.date_paid is not None
                else None
            ),
            tracking_key=transaction.tracking_key,
        )

    intent.last_checked_at = _now()
    expires_at = _aware(intent.expires_at)
    if (
        not paid_transactions
        and expires_at is not None
        and _now() >= expires_at
        and intent.status == "awaiting"
    ):
        intent.status = "expired"
        if intent.sale is not None and intent.sale.status == "pending":
            intent.sale.status = "por_conciliar"
            stall = await db.get(Stall, intent.sale.stall_id)
            stall_name = stall.name if stall is not None else "Puesto"
            await notify(
                db,
                business_id=principal.business_id,
                trigger="codi_not_received",
                title="Pago CoDi no llegó",
                body=(
                    f"Pago CoDi de ${intent.amount_cents / 100:,.2f} en "
                    f"{stall_name} no llegó. Quedó Por conciliar."
                ),
                payload={
                    "sale_id": str(intent.sale.id),
                    "folio": intent.sale.folio,
                    "amount_cents": intent.amount_cents,
                    "stall_id": str(intent.sale.stall_id),
                },
                dedupe_key=f"codi_not_received:{intent.id}",
                whatsapp=True,
            )
    await db.commit()
    return intent


async def create_verification_intent(
    db: AsyncSession,
    principal: Principal,
    client: PeyClient,
) -> PaymentIntent:
    integration = await get_or_create_integration(db, principal.business_id)
    api_key = decrypt_secret(integration.api_key_enc)
    if api_key is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PEY_API_KEY_REQUERIDA",
        )

    latest = await db.scalar(
        select(PaymentIntent)
        .where(
            PaymentIntent.business_id == principal.business_id,
            PaymentIntent.purpose == "verification",
        )
        .order_by(PaymentIntent.created_at.desc())
        .limit(1)
    )
    if latest is not None:
        expires_at = _aware(latest.expires_at)
        created_at = _aware(latest.created_at)
        integration_updated_at = _aware(integration.updated_at)
        belongs_to_current_key = (
            created_at is None
            or integration_updated_at is None
            or created_at >= integration_updated_at
        )
        if latest.status == "paid" and integration.test_paid_at is not None:
            return latest
        if (
            latest.status in ("created", "awaiting")
            and belongs_to_current_key
            and expires_at is not None
            and expires_at > _now()
        ):
            return latest

    num_ref = await _allocate_num_ref(db, principal.business_id)
    settings = get_settings()
    expiration = clamp_qr_expiration(settings.pey_qr_expiration_seconds)
    try:
        qr = await client.create_codi_qr(
            api_key=api_key,
            amount_cents=VERIFICATION_AMOUNT_CENTS,
            concept="Verificación MESA",
            num_ref=num_ref,
            expiration_seconds=expiration,
            bank_account_id=_qr_bank_account_id(integration),
            metadata={"purpose": "verification"},
            generate_image=True,
        )
    except PeyError as exc:
        _raise_pey_error(exc)
        raise

    intent = PaymentIntent(
        business_id=principal.business_id,
        sale_id=None,
        purpose="verification",
        method="codi",
        status="awaiting",
        amount_cents=VERIFICATION_AMOUNT_CENTS,
        provider_qr_id=qr.id,
        qr_string=qr.qr_string,
        qr_image_base64=qr.qr_image_base64,
        num_ref=num_ref,
        expires_at=_now() + timedelta(seconds=expiration),
        created_by_user_id=principal.user.id,
    )
    db.add(intent)
    await db.commit()
    return intent


def _event_payload(payload: dict[str, Any]) -> dict[str, Any]:
    normalized = dict(payload)
    if "metadata" in normalized:
        normalized["metadata"] = stringify_metadata(normalized.get("metadata"))
    return json.loads(json.dumps(normalized, default=str))


def _new_event(
    *,
    business_id: uuid.UUID,
    event_type: str,
    status: str,
    payload: dict[str, Any],
    source: str,
    webhook_id: str | None = None,
    transaction_id: str | None = None,
    codi_qr_id: str | None = None,
    amount_cents: int | None = None,
    payment_intent_id: uuid.UUID | None = None,
    sale_id: uuid.UUID | None = None,
) -> WebhookEvent:
    return WebhookEvent(
        business_id=business_id,
        payment_intent_id=payment_intent_id,
        sale_id=sale_id,
        webhook_id=webhook_id,
        transaction_id=transaction_id,
        event_type=event_type,
        codi_qr_id=codi_qr_id,
        amount_cents=amount_cents,
        status=status,
        source=source,
        signature_valid=True,
        payload=_event_payload(payload),
    )


async def _apply_payment(
    db: AsyncSession,
    *,
    integration: PeyIntegration,
    intent: PaymentIntent,
    provider_transaction_id: str,
    amount_cents: int,
    source: str,
    payload: dict[str, Any],
    event_type: str,
    paid_at: datetime | None = None,
    webhook_id: str | None = None,
    tracking_key: str | None = None,
) -> str:
    existing_event = await db.scalar(
        select(WebhookEvent).where(
            WebhookEvent.transaction_id == provider_transaction_id
        )
    )
    if existing_event is not None:
        if source == "webhook":
            existing_event.delivery_count += 1
        return "duplicate"
    if intent.provider_transaction_id == provider_transaction_id:
        return "duplicate"

    applied_at = paid_at or _now()
    if amount_cents != intent.amount_cents:
        intent.status = "mismatch"
        if intent.sale is not None:
            intent.sale.status = "por_conciliar"
        db.add(
            _new_event(
                business_id=intent.business_id,
                event_type=event_type,
                status="mismatch",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=provider_transaction_id,
                codi_qr_id=intent.provider_qr_id,
                amount_cents=amount_cents,
                payment_intent_id=intent.id,
                sale_id=intent.sale_id,
            )
        )
        return "mismatch"

    if intent.status == "paid":
        intent.status = "por_conciliar"
        if intent.sale is not None:
            intent.sale.status = "por_conciliar"
        db.add(
            _new_event(
                business_id=intent.business_id,
                event_type=event_type,
                status="mismatch",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=provider_transaction_id,
                codi_qr_id=intent.provider_qr_id,
                amount_cents=amount_cents,
                payment_intent_id=intent.id,
                sale_id=intent.sale_id,
            )
        )
        return "por_conciliar"

    if intent.purpose == "verification":
        intent.status = "paid"
        intent.paid_at = applied_at
        intent.verified_via = source
        intent.provider_transaction_id = provider_transaction_id
        if tracking_key:
            intent.tracking_key = tracking_key
        integration.test_paid_at = integration.test_paid_at or applied_at
        integration.linked_at = integration.linked_at or applied_at
        db.add(
            _new_event(
                business_id=intent.business_id,
                event_type=event_type,
                status="processed",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=provider_transaction_id,
                codi_qr_id=intent.provider_qr_id,
                amount_cents=amount_cents,
                payment_intent_id=intent.id,
            )
        )
        return "processed"

    if intent.sale_id is None:
        intent.status = "por_conciliar"
        db.add(
            _new_event(
                business_id=intent.business_id,
                event_type=event_type,
                status="orphan",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=provider_transaction_id,
                codi_qr_id=intent.provider_qr_id,
                amount_cents=amount_cents,
                payment_intent_id=intent.id,
            )
        )
        return "orphan"

    sale = await db.scalar(
        select(Sale)
        .options(selectinload(Sale.items))
        .where(
            Sale.id == intent.sale_id,
            Sale.business_id == intent.business_id,
        )
        .with_for_update()
    )
    if sale is None:
        intent.status = "por_conciliar"
        db.add(
            _new_event(
                business_id=intent.business_id,
                event_type=event_type,
                status="orphan",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=provider_transaction_id,
                codi_qr_id=intent.provider_qr_id,
                amount_cents=amount_cents,
                payment_intent_id=intent.id,
            )
        )
        return "orphan"

    if sale.status in ("paid", "cancelled"):
        intent.status = "por_conciliar"
        sale.status = "por_conciliar" if sale.status == "paid" else "cancelled"
        db.add(
            _new_event(
                business_id=intent.business_id,
                event_type=event_type,
                status="mismatch",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=provider_transaction_id,
                codi_qr_id=intent.provider_qr_id,
                amount_cents=amount_cents,
                payment_intent_id=intent.id,
                sale_id=sale.id,
            )
        )
        return "mismatch"

    product_ids = [
        item.product_id for item in sale.items if item.product_id is not None
    ]
    stock_by_product: dict[uuid.UUID, StockLevel] = {}
    if product_ids:
        stock_rows = (
            await db.scalars(
                select(StockLevel)
                .where(
                    StockLevel.business_id == intent.business_id,
                    StockLevel.stall_id == sale.stall_id,
                    StockLevel.product_id.in_(product_ids),
                )
                .order_by(StockLevel.product_id)
                .with_for_update()
            )
        ).all()
        stock_by_product = {row.product_id: row for row in stock_rows}

    stock_ok = True
    for item in sale.items:
        if item.product_id is None:
            stock_ok = False
            break
        stock = stock_by_product.get(item.product_id)
        if stock is None or stock.quantity < item.quantity:
            stock_ok = False
            break

    if not stock_ok:
        intent.status = "por_conciliar"
        sale.status = "por_conciliar"
        intent.paid_at = applied_at
        intent.verified_via = source
        intent.provider_transaction_id = provider_transaction_id
        if tracking_key:
            intent.tracking_key = tracking_key
        db.add(
            _new_event(
                business_id=intent.business_id,
                event_type=event_type,
                status="mismatch",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=provider_transaction_id,
                codi_qr_id=intent.provider_qr_id,
                amount_cents=amount_cents,
                payment_intent_id=intent.id,
                sale_id=sale.id,
            )
        )
        return "por_conciliar"

    was_reconciled = sale.status == "por_conciliar"
    for item in sale.items:
        assert item.product_id is not None
        stock_by_product[item.product_id].quantity -= item.quantity
        db.add(
            InventoryMovement(
                business_id=intent.business_id,
                stall_id=sale.stall_id,
                product_id=item.product_id,
                movement_type="venta",
                quantity_delta=-item.quantity,
                note=f"Venta {sale.folio}",
                sale_id=sale.id,
                created_by_user_id=intent.created_by_user_id,
            )
        )

    sale.status = "paid"
    intent.status = "paid"
    intent.paid_at = applied_at
    intent.verified_via = source
    intent.provider_transaction_id = provider_transaction_id
    if tracking_key:
        intent.tracking_key = tracking_key

    business = await db.get(Business, intent.business_id)
    stall = await db.get(Stall, sale.stall_id)
    stall_name = stall.name if stall is not None else "Puesto"
    day = local_day(business.timezone if business is not None else None)
    for item in sale.items:
        assert item.product_id is not None
        await notify_sold_out(
            db,
            business_id=intent.business_id,
            stall_id=sale.stall_id,
            stall_name=stall_name,
            product_id=item.product_id,
            product_name=item.product_name,
            remaining=stock_by_product[item.product_id].quantity,
            day=day,
        )

    db.add(
        _new_event(
            business_id=intent.business_id,
            event_type=event_type,
            status="processed",
            payload=payload,
            source=source,
            webhook_id=webhook_id,
            transaction_id=provider_transaction_id,
            codi_qr_id=intent.provider_qr_id,
            amount_cents=amount_cents,
            payment_intent_id=intent.id,
            sale_id=sale.id,
        )
    )
    if was_reconciled:
        await notify(
            db,
            business_id=intent.business_id,
            trigger="codi_reconciled",
            title="Pago CoDi conciliado",
            body=(
                f"Se concilió pago CoDi de ${amount_cents / 100:,.2f} en "
                f"{stall_name}. Folio {sale.folio}."
            ),
            payload={
                "sale_id": str(sale.id),
                "folio": sale.folio,
                "amount_cents": amount_cents,
                "stall_id": str(sale.stall_id),
            },
            dedupe_key=f"codi_reconciled:{sale.id}:{provider_transaction_id}",
            whatsapp=True,
        )
    return "processed"


async def process_webhook(
    db: AsyncSession,
    integration: PeyIntegration,
    payload: dict[str, Any],
    *,
    webhook_id: str | None,
    source: str = "webhook",
    client: PeyClient | None = None,
) -> str:
    event_type = str(payload.get("type") or "")
    raw_amount = payload.get("amount")
    amount_cents: int | None = None
    if raw_amount is not None:
        try:
            amount_cents = pesos_to_cents(raw_amount)
        except ValueError:
            amount_cents = None

    tx_id_raw = payload.get("transactionId")
    transaction_id = str(tx_id_raw) if tx_id_raw is not None else None

    if webhook_id:
        existing_webhook = await db.scalar(
            select(WebhookEvent).where(WebhookEvent.webhook_id == webhook_id)
        )
        if existing_webhook is not None:
            existing_webhook.delivery_count += 1
            await db.commit()
            return "duplicate"
    if transaction_id:
        existing_transaction = await db.scalar(
            select(WebhookEvent).where(
                WebhookEvent.transaction_id == transaction_id
            )
        )
        if existing_transaction is not None:
            existing_transaction.delivery_count += 1
            await db.commit()
            return "duplicate"

    if event_type == "bank.account.updated":
        bank_account_id = payload.get("bankAccountId")
        if bank_account_id is not None:
            bank_account_id = str(bank_account_id)
        if (
            bank_account_id is None
            or integration.bank_account_id != bank_account_id
        ):
            db.add(
                _new_event(
                    business_id=integration.business_id,
                    event_type=event_type or "bank.account.updated",
                    status="orphan",
                    payload=payload,
                    source=source,
                    webhook_id=webhook_id,
                    codi_qr_id=None,
                )
            )
            await db.commit()
            return "orphan"
        status_value = payload.get("codiStatus")
        if isinstance(status_value, str):
            integration.codi_status = status_value.upper()
        db.add(
            _new_event(
                business_id=integration.business_id,
                event_type=event_type,
                status="processed",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
            )
        )
        await db.commit()
        return "processed"

    if event_type not in CODI_PAYMENT_EVENTS:
        db.add(
            _new_event(
                business_id=integration.business_id,
                event_type=event_type or "unknown",
                status="ignored",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=transaction_id,
                amount_cents=amount_cents,
            )
        )
        await db.commit()
        return "ignored"

    if not transaction_id:
        db.add(
            _new_event(
                business_id=integration.business_id,
                event_type=event_type,
                status="mismatch",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=transaction_id,
                amount_cents=amount_cents,
            )
        )
        await db.commit()
        return "mismatch"

    qr_id_raw = payload.get("codiQrId")
    qr_id = str(qr_id_raw) if qr_id_raw is not None else None
    intent = None
    if qr_id is not None:
        intent = await db.scalar(
            select(PaymentIntent)
            .options(selectinload(PaymentIntent.sale))
            .where(
                PaymentIntent.business_id == integration.business_id,
                PaymentIntent.provider_qr_id == qr_id,
            )
        )
    if intent is None:
        db.add(
            _new_event(
                business_id=integration.business_id,
                event_type=event_type,
                status="orphan",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=transaction_id,
                codi_qr_id=qr_id,
                amount_cents=amount_cents,
            )
        )
        await db.commit()
        return "orphan"

    api_key = decrypt_secret(integration.api_key_enc)
    if api_key is None:
        db.add(
            _new_event(
                business_id=integration.business_id,
                event_type=event_type,
                status="mismatch",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=transaction_id,
                codi_qr_id=qr_id,
                amount_cents=amount_cents,
                payment_intent_id=intent.id,
                sale_id=intent.sale_id,
            )
        )
        await db.commit()
        return "mismatch"

    pey = client or get_pey_client()
    try:
        confirmed = await pey.get_transaction(
            api_key=api_key,
            transaction_id=transaction_id,
        )
    except PeyError:
        db.add(
            _new_event(
                business_id=integration.business_id,
                event_type=event_type,
                status="mismatch",
                payload=payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=transaction_id,
                codi_qr_id=qr_id,
                amount_cents=amount_cents,
                payment_intent_id=intent.id,
                sale_id=intent.sale_id,
            )
        )
        await db.commit()
        return "mismatch"

    if confirmed.status.upper() != "PAID":
        db.add(
            _new_event(
                business_id=integration.business_id,
                event_type=event_type,
                status="ignored",
                payload=confirmed.payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=transaction_id,
                codi_qr_id=qr_id,
                amount_cents=confirmed.amount_cents,
                payment_intent_id=intent.id,
                sale_id=intent.sale_id,
            )
        )
        await db.commit()
        return "ignored"

    if confirmed.amount_cents != intent.amount_cents:
        intent.status = "mismatch"
        if intent.sale is not None:
            intent.sale.status = "por_conciliar"
        db.add(
            _new_event(
                business_id=integration.business_id,
                event_type=event_type,
                status="mismatch",
                payload=confirmed.payload,
                source=source,
                webhook_id=webhook_id,
                transaction_id=transaction_id,
                codi_qr_id=qr_id,
                amount_cents=confirmed.amount_cents,
                payment_intent_id=intent.id,
                sale_id=intent.sale_id,
            )
        )
        await db.commit()
        return "mismatch"

    settle_payload = dict(confirmed.payload)
    settle_payload["metadata"] = stringify_metadata(settle_payload.get("metadata"))
    webhook_meta = stringify_metadata(payload.get("metadata"))
    if webhook_meta:
        settle_payload["metadata"] = {
            **webhook_meta,
            **settle_payload["metadata"],
        }

    paid_at = _parse_paid_at(
        confirmed.date_paid
        if confirmed.date_paid is not None
        else payload.get("datePaid")
    )
    result = await _apply_payment(
        db,
        integration=integration,
        intent=intent,
        provider_transaction_id=transaction_id,
        amount_cents=confirmed.amount_cents,
        source=source,
        payload=settle_payload,
        event_type=event_type,
        paid_at=paid_at,
        webhook_id=webhook_id,
        tracking_key=confirmed.tracking_key,
    )
    await db.commit()
    return result


def _parse_paid_at(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        timestamp = float(value)
        if timestamp > 10_000_000_000:
            timestamp /= 1000
        try:
            return datetime.fromtimestamp(timestamp, UTC)
        except (OverflowError, OSError, ValueError):
            return None
    if isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
        if parsed.tzinfo is None:
            return parsed.replace(tzinfo=UTC)
        return parsed.astimezone(UTC)
    return None
