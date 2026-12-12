import base64
import hashlib
import hmac
import logging
import time
from collections.abc import Mapping

logger = logging.getLogger("mesa.webhooks")


def _decode_webhook_secret(secret: str) -> bytes:
    """Canonical Standard Webhooks key: base64 payload after optional `whsec_`."""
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


def _diag_key_variants(secret: str) -> list[tuple[str, bytes]]:
    """TEMP: try key interpretations Pey might use. Remove after diagnosis."""
    full = secret.strip()
    stripped = full.removeprefix("whsec_") if full.startswith("whsec_") else full
    variants: list[tuple[str, bytes]] = []
    padded = stripped + "=" * (-len(stripped) % 4)
    try:
        variants.append(
            (
                "b64_stripped",
                base64.b64decode(
                    padded.encode("ascii"),
                    altchars=b"-_",
                    validate=True,
                ),
            )
        )
    except (ValueError, TypeError):
        pass
    variants.append(("utf8_stripped", stripped.encode("utf-8")))
    if full != stripped:
        variants.append(("utf8_full", full.encode("utf-8")))
    return variants


def _diag_content_variants(
    message_id: str,
    timestamp: int,
    body: bytes,
) -> list[tuple[str, bytes]]:
    """TEMP: try signed-content shapes. Remove after diagnosis."""
    return [
        ("id_ts_body", f"{message_id}.{timestamp}.".encode() + body),
        ("ts_body", f"{timestamp}.".encode() + body),
        ("body_only", body),
    ]


def _signature_matches(signature_header: str, expected_b64: str) -> bool:
    for candidate in signature_header.split():
        if not candidate.startswith("v1,"):
            continue
        provided = candidate[3:]
        if len(provided) != len(expected_b64):
            continue
        if hmac.compare_digest(provided, expected_b64):
            return True
    return False


def verify_standard_webhook(
    secret: str,
    headers: Mapping[str, str],
    body: bytes,
    *,
    tolerance_seconds: int = 300,
    now: int | None = None,
) -> bool:
    """
    TEMP diagnostic verifier: tries key × content variants and logs
    `webhook_verify` so one Pey resend isolates the signing scheme.
    Keep canonical return semantics (match + timestamp tolerance).
    """
    message_id = headers.get("webhook-id") or headers.get("Webhook-Id")
    timestamp_header = headers.get("webhook-timestamp") or headers.get(
        "Webhook-Timestamp"
    )
    signature_header = headers.get("webhook-signature") or headers.get(
        "Webhook-Signature"
    )
    if not message_id or not timestamp_header or not signature_header:
        logger.warning(
            "webhook_verify ok=False matched=none reason=missing_headers "
            "sig_present=%s body_len=%s",
            bool(signature_header),
            len(body),
        )
        return False

    try:
        timestamp = int(timestamp_header)
    except (TypeError, ValueError):
        logger.warning(
            "webhook_verify ok=False matched=none reason=bad_timestamp "
            "body_len=%s",
            len(body),
        )
        return False

    current = int(time.time()) if now is None else now
    ts_age_s = current - timestamp
    within_tolerance = abs(ts_age_s) <= tolerance_seconds

    matched: str | None = None
    for key_name, key_bytes in _diag_key_variants(secret):
        for content_name, signed in _diag_content_variants(
            message_id, timestamp, body
        ):
            digest = hmac.new(key_bytes, signed, hashlib.sha256).digest()
            expected = base64.b64encode(digest).decode("ascii")
            if _signature_matches(signature_header, expected):
                matched = f"{key_name}:{content_name}"
                break
        if matched:
            break

    ok = matched is not None and within_tolerance
    logger.warning(
        "webhook_verify ok=%s matched=%s ts_age_s=%s within_tolerance=%s "
        "sig_present=%s body_len=%s body_sha256=%s",
        ok,
        matched or "none",
        ts_age_s,
        within_tolerance,
        True,
        len(body),
        hashlib.sha256(body).hexdigest()[:16],
    )
    return ok
