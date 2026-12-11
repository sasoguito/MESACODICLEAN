import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_current_principal
from app.core.db import get_db
from app.schemas.payment import (
    CodiIntentCreateRequest,
    CodiIntentResponse,
    PaymentIntentOut,
)
from app.schemas.sale import SaleOut
from app.services.payment_views import payment_intent_out
from app.services.payments import (
    create_codi_intent,
    poll_intent,
)
from app.services.pey_client import PeyClient, get_pey_client

router = APIRouter()


@router.post("/codi-intents", response_model=CodiIntentResponse)
async def post_codi_intent(
    payload: CodiIntentCreateRequest,
    response: Response,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
    client: PeyClient = Depends(get_pey_client),
) -> CodiIntentResponse:
    sale, intent, created = await create_codi_intent(
        db,
        principal,
        payload,
        client,
    )
    if created:
        response.status_code = status.HTTP_201_CREATED
    else:
        response.status_code = status.HTTP_200_OK
    return CodiIntentResponse(
        sale=SaleOut.model_validate(sale) if sale is not None else None,
        intent=payment_intent_out(intent),
    )


@router.get("/intents/{intent_id}", response_model=PaymentIntentOut)
async def get_payment_intent(
    intent_id: uuid.UUID,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
    client: PeyClient = Depends(get_pey_client),
) -> PaymentIntentOut:
    intent = await poll_intent(db, principal, intent_id, client)
    return payment_intent_out(intent)


@router.post("/intents/{intent_id}/verify", response_model=PaymentIntentOut)
async def verify_payment_intent(
    intent_id: uuid.UUID,
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
    client: PeyClient = Depends(get_pey_client),
) -> PaymentIntentOut:
    intent = await poll_intent(db, principal, intent_id, client, force=True)
    return payment_intent_out(intent)
