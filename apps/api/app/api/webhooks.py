import hashlib
import json
import logging
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import PlainTextResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import decrypt_secret
from app.core.db import get_db
from app.core.webhooks import verify_standard_webhook
from app.models.pey_integration import PeyIntegration
from app.services.attendance_reminders import apply_whatsapp_reply
from app.services.payments import process_webhook
from app.services.pey_client import PeyClient, get_pey_client
from app.services.whatsapp import verify_webhook_signature

logger = logging.getLogger("mesa.webhooks")
router = APIRouter()


@router.post("/webhooks/pey/{webhook_token}", status_code=status.HTTP_202_ACCEPTED)
async def receive_pey_webhook(
    webhook_token: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
    pey_client: PeyClient = Depends(get_pey_client),
) -> dict[str, str]:
    integration = await db.scalar(
        select(PeyIntegration).where(
            PeyIntegration.webhook_token == webhook_token
        )
    )
    if integration is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="WEBHOOK_NO_ENCONTRADO",
        )

    secret = decrypt_secret(integration.webhook_secret_enc)
    if secret is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="WEBHOOK_NO_CONFIGURADO",
        )

    raw_body = await request.body()
    # TEMP: diagnóstico de 401 en firma Pey — quitar tras identificar la causa.
    sig_header = request.headers.get("webhook-signature", "")
    logger.warning(
        "webhook_diag webhook_id=%s sig_present=%s sig_prefix=%s "
        "secret_starts_whsec=%s secret_len=%s body_len=%s body_sha256=%s",
        request.headers.get("webhook-id", "")[:12],
        bool(sig_header),
        sig_header[:16] if sig_header else "",
        secret.startswith("whsec_") if secret else False,
        len(secret) if secret else 0,
        len(raw_body),
        hashlib.sha256(raw_body).hexdigest()[:16],
    )
    settings = get_settings()
    if not verify_standard_webhook(
        secret,
        request.headers,
        raw_body,
        tolerance_seconds=settings.pey_webhook_tolerance_seconds,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="FIRMA_INVALIDA",
        )

    try:
        payload: Any = json.loads(raw_body)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="PAYLOAD_INVALIDO",
        ) from exc
    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="PAYLOAD_INVALIDO",
        )

    api_key_id = payload.get("apiKeyId")
    if api_key_id is not None:
        api_key_id = str(api_key_id)
        if (
            integration.pey_api_key_id is not None
            and integration.pey_api_key_id != api_key_id
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="API_KEY_NO_COINCIDE",
            )
        integration.pey_api_key_id = api_key_id

    try:
        result = await process_webhook(
            db,
            integration,
            payload,
            webhook_id=request.headers.get("webhook-id"),
            client=pey_client,
        )
    except IntegrityError:
        await db.rollback()
        result = "duplicate"

    return {"status": result}


@router.get("/webhooks/whatsapp")
async def verify_whatsapp_webhook(
    mode: str = Query(alias="hub.mode", default=""),
    token: str = Query(alias="hub.verify_token", default=""),
    challenge: str = Query(alias="hub.challenge", default=""),
) -> PlainTextResponse:
    settings = get_settings()
    if mode == "subscribe" and token and token == settings.whatsapp_verify_token:
        return PlainTextResponse(challenge)
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="WEBHOOK_NO_VERIFICADO")


@router.post("/webhooks/whatsapp", status_code=status.HTTP_200_OK)
async def receive_whatsapp_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    raw = await request.body()
    settings = get_settings()
    if settings.whatsapp_app_secret and not verify_webhook_signature(
        raw, request.headers.get("x-hub-signature-256")
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="FIRMA_INVALIDA")
    try:
        payload = json.loads(raw.decode("utf-8") or "{}")
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="JSON_INVALIDO",
        ) from exc
    for entry in payload.get("entry") or []:
        for change in entry.get("changes") or []:
            value = change.get("value") or {}
            for message in value.get("messages") or []:
                sender = str(message.get("from") or "")
                text = ((message.get("text") or {}).get("body")) or ""
                if sender and text:
                    await apply_whatsapp_reply(db, sender, str(text))
    return {"status": "ok"}
