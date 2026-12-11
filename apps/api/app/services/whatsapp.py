from __future__ import annotations

import hashlib
import hmac
import logging

import httpx

from app.core.config import get_settings

logger = logging.getLogger("mesa.whatsapp")


class WhatsAppError(RuntimeError):
    pass


def whatsapp_configured() -> bool:
    settings = get_settings()
    return bool(settings.whatsapp_token and settings.whatsapp_phone_number_id)


async def send_whatsapp_text(to_e164: str, body: str) -> str | None:
    """Send a WhatsApp Cloud API text. Returns the message id, or None if unset."""
    settings = get_settings()
    if not whatsapp_configured():
        logger.info("whatsapp skipped; Cloud API is not configured")
        return None
    digits = "".join(ch for ch in to_e164 if ch.isdigit())
    if not digits:
        return None
    url = (
        f"https://graph.facebook.com/{settings.whatsapp_api_version}/"
        f"{settings.whatsapp_phone_number_id}/messages"
    )
    payload = {
        "messaging_product": "whatsapp",
        "to": digits,
        "type": "text",
        "text": {"preview_url": False, "body": body[:4096]},
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.post(
            url,
            json=payload,
            headers={"Authorization": f"Bearer {settings.whatsapp_token}"},
        )
    if response.status_code >= 400:
        logger.warning("whatsapp send failed status=%s", response.status_code)
        raise WhatsAppError("WHATSAPP_ENVIO_FALLO")
    data = response.json()
    messages = data.get("messages") or []
    if messages and isinstance(messages[0], dict):
        message_id = messages[0].get("id")
        return str(message_id) if message_id else None
    return None


def verify_webhook_signature(raw_body: bytes, header: str | None) -> bool:
    settings = get_settings()
    secret = settings.whatsapp_app_secret
    if not secret:
        return False
    if not header or not header.startswith("sha256="):
        return False
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(header.removeprefix("sha256="), expected)
