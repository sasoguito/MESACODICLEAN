import base64
import hashlib
import hmac
import time
from collections.abc import Mapping


def _decode_webhook_secret(secret: str) -> bytes:
    raw = secret.strip()
    if raw.startswith("whsec_"):
        raw = raw.removeprefix("whsec_")
    padded = raw + "=" * (-len(raw) % 4)
    try:
        return base64.b64decode(
            padded.encode("ascii"),
            altchars=b"-_",
            validate=True,
        )
    except (ValueError, TypeError):
        return raw.encode("utf-8")


def verify_standard_webhook(
    secret: str,
    headers: Mapping[str, str],
    body: bytes,
    *,
    tolerance_seconds: int = 300,
    now: int | None = None,
) -> bool:
    message_id = headers.get("webhook-id") or headers.get("Webhook-Id")
    timestamp_header = headers.get("webhook-timestamp") or headers.get(
        "Webhook-Timestamp"
    )
    signature_header = headers.get("webhook-signature") or headers.get(
        "Webhook-Signature"
    )
    if not message_id or not timestamp_header or not signature_header:
        return False

    try:
        timestamp = int(timestamp_header)
    except (TypeError, ValueError):
        return False

    current = int(time.time()) if now is None else now
    if abs(current - timestamp) > tolerance_seconds:
        return False

    signed = f"{message_id}.{timestamp}.".encode() + body
    digest = hmac.new(
        _decode_webhook_secret(secret),
        signed,
        hashlib.sha256,
    ).digest()
    expected = base64.b64encode(digest).decode("ascii")

    for candidate in signature_header.split():
        if candidate.startswith("v1,") and hmac.compare_digest(
            candidate[3:],
            expected,
        ):
            return True
    return False
