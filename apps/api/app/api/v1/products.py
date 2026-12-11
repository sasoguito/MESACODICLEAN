import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal, require_owner
from app.api.v1.access import get_product_or_404
from app.core.db import get_db
from app.models.base import utcnow
from app.models.product import Product
from app.schemas.product import (
    ProductCreateRequest,
    ProductOut,
    ProductUpdateRequest,
)

router = APIRouter()


@router.post("", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
async def create_product(
    payload: ProductCreateRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> ProductOut:
    product = Product(
        business_id=principal.business_id,
        name=payload.name,
        price_cents=payload.price_cents,
        category=payload.category,
        photo_url=payload.photo_url,
        is_available=payload.is_available,
    )
    db.add(product)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PRODUCTO_DUPLICADO",
        ) from exc
    return ProductOut.model_validate(product)


@router.get("", response_model=list[ProductOut])
async def list_products(
    category: str | None = Query(default=None, max_length=64),
    available_only: bool = Query(default=False),
    include_archived: bool = Query(default=False),
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> list[ProductOut]:
    query = select(Product).where(Product.business_id == principal.business_id)
    if not include_archived:
        query = query.where(Product.archived_at.is_(None))
    if category is not None:
        query = query.where(Product.category == category)
    if available_only:
        query = query.where(Product.is_available.is_(True))
    products = (await db.scalars(query.order_by(Product.name))).all()
    return [ProductOut.model_validate(product) for product in products]


@router.get("/{product_id}", response_model=ProductOut)
async def get_product(
    product_id: uuid.UUID,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> ProductOut:
    product = await get_product_or_404(db, principal.business_id, product_id)
    return ProductOut.model_validate(product)


@router.patch("/{product_id}", response_model=ProductOut)
async def update_product(
    product_id: uuid.UUID,
    payload: ProductUpdateRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> ProductOut:
    product = await get_product_or_404(db, principal.business_id, product_id)
    data = payload.model_dump(exclude_unset=True)
    for field in ("name", "price_cents", "is_available"):
        if field in data and data[field] is None:
            raise HTTPException(
                status_code=422,
                detail=f"{field.upper()}_REQUERIDO",
            )

    for field, value in data.items():
        setattr(product, field, value)

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PRODUCTO_DUPLICADO",
        ) from exc
    return ProductOut.model_validate(product)


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deactivate_product(
    product_id: uuid.UUID,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> Response:
    product = await get_product_or_404(db, principal.business_id, product_id)
    if product.archived_at is None:
        product.archived_at = utcnow()
    product.is_available = False
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{product_id}/sold-out", response_model=ProductOut)
async def mark_product_sold_out(
    product_id: uuid.UUID,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> ProductOut:
    product = await get_product_or_404(db, principal.business_id, product_id)
    product.is_available = False
    await db.commit()
    return ProductOut.model_validate(product)


@router.post("/{product_id}/available", response_model=ProductOut)
async def mark_product_available(
    product_id: uuid.UUID,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> ProductOut:
    product = await get_product_or_404(db, principal.business_id, product_id)
    product.is_available = True
    await db.commit()
    return ProductOut.model_validate(product)
