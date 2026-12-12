import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal, require_owner
from app.core.crypto import decrypt_secret, encrypt_secret, mask_secret
from app.core.db import get_db
from app.models.base import utcnow
from app.models.business import Business
from app.models.employee import Employee
from app.models.payment_intent import PaymentIntent
from app.models.product import Product
from app.models.stall import Stall
from app.models.stock_level import StockLevel
from app.schemas.business import (
    BusinessOut,
    BusinessUpdateRequest,
    WhatsAppConnectRequest,
    WhatsAppContactOut,
    WhatsAppStatusOut,
)
from app.schemas.pey import PeyOnboardingStatus
from app.schemas.product import ProductOut
from app.schemas.seed import CleanupCatalogResponse, SeedDemoResponse
from app.schemas.stall import StallOut
from app.services.payments import get_integration, get_or_create_integration
from app.services.pey_onboarding import build_onboarding_status, business_out

router = APIRouter()

_REQUIRED_FIELDS = ("name", "owner_name", "owner_phone", "timezone")
_DEMO_PRODUCTS = (
    ("Chicharrones", 3000, "Comida"),
    ("Papas", 4500, "Comida"),
)
_DEMO_PRODUCT_NAMES = frozenset(name for name, _price, _category in _DEMO_PRODUCTS)
_JUNK_PRODUCT_NAMES = frozenset(
    {
        "prueba auditoria",
        "prueba auditoría",
        "prueba codi",
    }
)


def _normalize_product_name(name: str) -> str:
    return " ".join(name.strip().lower().split())


def _is_junk_product(product: Product) -> bool:
    if product.price_cents <= 1:
        return True
    return _normalize_product_name(product.name) in _JUNK_PRODUCT_NAMES


def _archive_product(product: Product) -> None:
    product.archived_at = utcnow()
    product.is_available = False


async def _archive_junk_products(db: AsyncSession, business_id: uuid.UUID) -> int:
    """Archive $0.01 / prueba SKUs. Returns how many were newly archived."""
    rows = (
        await db.scalars(
            select(Product).where(
                Product.business_id == business_id,
                Product.archived_at.is_(None),
            )
        )
    ).all()
    archived = 0
    for product in rows:
        if _is_junk_product(product):
            _archive_product(product)
            archived += 1
    return archived


async def _archive_non_demo_products(db: AsyncSession, business_id: uuid.UUID) -> int:
    """Archive every active product that is not a demo SKU."""
    rows = (
        await db.scalars(
            select(Product).where(
                Product.business_id == business_id,
                Product.archived_at.is_(None),
                Product.name.not_in(_DEMO_PRODUCT_NAMES),
            )
        )
    ).all()
    for product in rows:
        _archive_product(product)
    return len(rows)


@router.get("/me", response_model=BusinessOut)
async def get_my_business(
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> BusinessOut:
    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )
    integration = await get_integration(db, business.id)
    return business_out(business, integration)


@router.patch("/me", response_model=BusinessOut)
async def update_my_business(
    payload: BusinessUpdateRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> BusinessOut:
    data = payload.model_dump(exclude_unset=True)
    for field in _REQUIRED_FIELDS:
        if field in data and data[field] is None:
            raise HTTPException(
                status_code=422,
                detail=f"{field.upper()}_REQUERIDO",
            )

    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )

    whatsapp = data.pop("whatsapp_number", None)
    if "whatsapp_number" in payload.model_fields_set:
        business.whatsapp_number = encrypt_secret(whatsapp) if whatsapp else None
    token = data.pop("whatsapp_api_token", None)
    if "whatsapp_api_token" in payload.model_fields_set:
        business.whatsapp_api_token = encrypt_secret(token) if token else None
    for field, value in data.items():
        setattr(business, field, value)

    await db.commit()
    integration = await get_integration(db, business.id)
    return business_out(business, integration)


@router.get("/me/whatsapp", response_model=WhatsAppStatusOut)
async def get_whatsapp_status(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> WhatsAppStatusOut:
    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )
    number = decrypt_secret(business.whatsapp_number)
    employees = (
        await db.scalars(
            select(Employee).where(
                Employee.business_id == principal.business_id,
                Employee.status == "active",
            )
        )
    ).all()
    contacts: list[WhatsAppContactOut] = []
    for employee in employees:
        phone = decrypt_secret(employee.whatsapp_number) or employee.phone
        if phone:
            contacts.append(
                WhatsAppContactOut(
                    name=employee.full_name,
                    nickname=employee.nickname,
                    phone=phone,
                )
            )
    return WhatsAppStatusOut(
        configured=bool(business.whatsapp_api_token and number),
        whatsapp_number_masked=mask_secret(number),
        contacts=contacts,
    )


@router.put("/me/whatsapp", response_model=WhatsAppStatusOut)
async def connect_whatsapp(
    payload: WhatsAppConnectRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> WhatsAppStatusOut:
    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )
    business.whatsapp_number = encrypt_secret(payload.whatsapp_number)
    business.whatsapp_api_token = encrypt_secret(payload.whatsapp_api_token)
    await db.commit()
    return await get_whatsapp_status(principal, db)


@router.delete("/me/whatsapp", response_model=WhatsAppStatusOut)
async def disconnect_whatsapp(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> WhatsAppStatusOut:
    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )
    business.whatsapp_number = None
    business.whatsapp_api_token = None
    await db.commit()
    return await get_whatsapp_status(principal, db)


@router.post("/me/whatsapp/test")
async def test_whatsapp(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Envía 'MESA conectado ✅' vía Cloud API. Devuelve el error real de Meta si falla."""
    import httpx

    from app.core.config import get_settings

    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )
    token = decrypt_secret(business.whatsapp_api_token)
    number = decrypt_secret(business.whatsapp_number)
    if not token or not number:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="WHATSAPP_NO_CONECTADO",
        )

    settings = get_settings()
    phone_id = settings.whatsapp_phone_number_id.strip()
    if not phone_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="WHATSAPP_PHONE_ID_FALTANTE",
        )

    digits = "".join(ch for ch in number if ch.isdigit())
    if digits.startswith("52") and len(digits) == 12:
        to = digits
    elif len(digits) == 10:
        to = f"52{digits}"
    else:
        to = digits

    url = (
        f"https://graph.facebook.com/{settings.whatsapp_api_version}"
        f"/{phone_id}/messages"
    )
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            response = await client.post(
                url,
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                },
                json={
                    "messaging_product": "whatsapp",
                    "to": to,
                    "type": "text",
                    "text": {"body": "MESA conectado ✅"},
                },
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"META_ERROR: {exc}",
        ) from exc

    if response.status_code >= 400:
        detail = response.text
        try:
            payload = response.json()
            err = payload.get("error") or {}
            detail = err.get("message") or err.get("error_user_msg") or detail
        except Exception:
            pass
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"META_ERROR: {detail}",
        )
    return {"status": "ok", "detail": "Mensaje de prueba enviado"}


@router.get("/me/onboarding-status", response_model=PeyOnboardingStatus)
async def get_onboarding_status(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PeyOnboardingStatus:
    integration = await get_or_create_integration(db, principal.business_id)
    await db.commit()
    verification_intent = await db.scalar(
        select(PaymentIntent)
        .where(
            PaymentIntent.business_id == principal.business_id,
            PaymentIntent.purpose == "verification",
        )
        .order_by(PaymentIntent.created_at.desc())
        .limit(1)
    )
    return build_onboarding_status(
        principal.business_id,
        integration,
        verification_intent,
    )


@router.post("/me/seed-demo", response_model=SeedDemoResponse)
async def seed_demo(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
    *,
    initial_stock: int = Query(50, ge=0, le=10_000),
) -> SeedDemoResponse:
    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )

    created_stalls = 0
    stall = await db.scalar(
        select(Stall)
        .where(Stall.business_id == principal.business_id)
        .order_by(Stall.created_at)
        .limit(1)
    )
    if stall is None:
        stall = Stall(
            business_id=principal.business_id,
            name="Puesto principal",
            address=business.street,
            schedule=business.schedule,
        )
        db.add(stall)
        await db.flush()
        created_stalls = 1

    products: list[Product] = []
    created_products = 0
    for name, price_cents, category in _DEMO_PRODUCTS:
        product = await db.scalar(
            select(Product).where(
                Product.business_id == principal.business_id,
                Product.name == name,
            )
        )
        if product is None:
            product = Product(
                business_id=principal.business_id,
                name=name,
                price_cents=price_cents,
                category=category,
                is_available=True,
            )
            db.add(product)
            await db.flush()
            created_products += 1
        else:
            product.price_cents = price_cents
            product.category = category
            product.is_available = True
            product.archived_at = None
        products.append(product)

    await _archive_non_demo_products(db, principal.business_id)
    await _archive_junk_products(db, principal.business_id)

    for product in products:
        stock = await db.scalar(
            select(StockLevel).where(
                StockLevel.business_id == principal.business_id,
                StockLevel.stall_id == stall.id,
                StockLevel.product_id == product.id,
            )
        )
        if stock is None:
            db.add(
                StockLevel(
                    business_id=principal.business_id,
                    stall_id=stall.id,
                    product_id=product.id,
                    quantity=initial_stock,
                )
            )
        elif stock.quantity < initial_stock:
            stock.quantity = initial_stock

    await db.commit()
    return SeedDemoResponse(
        stall=StallOut.model_validate(stall),
        products=[ProductOut.model_validate(product) for product in products],
        created_stalls=created_stalls,
        created_products=created_products,
    )


@router.post("/me/cleanup-catalog", response_model=CleanupCatalogResponse)
async def cleanup_catalog(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> CleanupCatalogResponse:
    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )
    archived = await _archive_junk_products(db, principal.business_id)
    await db.commit()
    return CleanupCatalogResponse(archived_products=archived)
