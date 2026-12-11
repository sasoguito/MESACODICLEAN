from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, require_owner
from app.core.db import get_db
from app.schemas.payment import PaymentIntentOut
from app.schemas.pey import (
    PeyApiKeyRequest,
    PeyBankAccountRequest,
    PeyIntegrationOut,
    PeyWebhookSecretRequest,
)
from app.services.payment_views import payment_intent_out
from app.services.payments import (
    create_verification_intent,
    delete_integration,
    get_or_create_integration,
    refresh_bank_account,
    register_bank_account,
    save_api_key,
    save_webhook_secret,
)
from app.services.pey_client import PeyClient, get_pey_client
from app.services.pey_onboarding import integration_out

router = APIRouter()


@router.get("/pey", response_model=PeyIntegrationOut)
async def get_pey_integration(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PeyIntegrationOut:
    integration = await get_or_create_integration(db, principal.business_id)
    await db.commit()
    return integration_out(principal.business_id, integration)


@router.put("/pey/api-key", response_model=PeyIntegrationOut)
async def put_pey_api_key(
    payload: PeyApiKeyRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PeyIntegrationOut:
    integration = await save_api_key(db, principal.business_id, payload.api_key)
    return integration_out(principal.business_id, integration)


@router.put("/pey/webhook-secret", response_model=PeyIntegrationOut)
async def put_pey_webhook_secret(
    payload: PeyWebhookSecretRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PeyIntegrationOut:
    integration = await save_webhook_secret(
        db,
        principal.business_id,
        payload.webhook_secret,
    )
    return integration_out(principal.business_id, integration)


@router.post("/pey/bank-account", response_model=PeyIntegrationOut)
async def post_pey_bank_account(
    payload: PeyBankAccountRequest,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
    client: PeyClient = Depends(get_pey_client),
) -> PeyIntegrationOut:
    integration = await register_bank_account(
        db,
        principal.business_id,
        payload,
        client,
    )
    return integration_out(principal.business_id, integration)


@router.post("/pey/bank-account/refresh", response_model=PeyIntegrationOut)
async def refresh_pey_bank_account(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
    client: PeyClient = Depends(get_pey_client),
) -> PeyIntegrationOut:
    integration = await refresh_bank_account(db, principal.business_id, client)
    return integration_out(principal.business_id, integration)


@router.post("/pey/test-001", response_model=PaymentIntentOut)
async def post_pey_test_001(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
    client: PeyClient = Depends(get_pey_client),
) -> PaymentIntentOut:
    intent = await create_verification_intent(db, principal, client)
    return payment_intent_out(intent)


@router.delete("/pey", status_code=status.HTTP_204_NO_CONTENT)
async def delete_pey_integration(
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await delete_integration(db, principal.business_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
