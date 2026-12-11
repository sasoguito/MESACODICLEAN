import base64
import hashlib
import hmac
import time
from decimal import Decimal

import pytest

from app.core.clabe import is_valid_clabe, normalize_clabe
from app.core.config import get_settings
from app.core.crypto import decrypt_secret, encrypt_secret, get_fernet, mask_secret
from app.core.money import cents_to_pesos, pesos_to_cents
from app.core.webhooks import verify_standard_webhook


def test_fernet_encrypts_and_decrypts_secret() -> None:
    secret = "pey_live_secret_abcdef1234567890"
    encrypted = encrypt_secret(secret)
    assert encrypted != secret
    assert secret not in encrypted
    assert decrypt_secret(encrypted) == secret
    assert decrypt_secret("not-a-fernet-token") is None


def test_non_fernet_key_can_be_used_for_development(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "encryption_key", "plain-development-secret")
    get_fernet.cache_clear()
    try:
        encrypted = encrypt_secret("value")
        assert decrypt_secret(encrypted) == "value"
    finally:
        get_fernet.cache_clear()


def test_secret_masking_only_keeps_last_four() -> None:
    assert mask_secret("ABCDEFGHIJKL") == "••••••••IJKL"
    assert mask_secret("1234") == "••••••••1234"
    assert mask_secret(None) is None


def test_clabe_validation_uses_check_digit() -> None:
    clabe = normalize_clabe("0121 8001 5826 2257 13")
    assert clabe == "012180015826225713"
    assert is_valid_clabe(clabe)
    assert not is_valid_clabe("012180015826225710")
    assert not is_valid_clabe("0121800158262257")


def test_money_boundary_conversion() -> None:
    assert pesos_to_cents(315.0) == 31500
    assert pesos_to_cents("0.01") == 1
    assert pesos_to_cents(Decimal("10.55")) == 1055
    assert cents_to_pesos(31500) == 315.0
    assert cents_to_pesos(1) == 0.01
    with pytest.raises(ValueError):
        pesos_to_cents(10.005)
    with pytest.raises(ValueError):
        pesos_to_cents(-1)
    with pytest.raises(ValueError):
        pesos_to_cents(float("inf"))


def test_standard_webhook_signature_verification() -> None:
    raw_secret = b"webhook-secret"
    secret = "whsec_" + base64.b64encode(raw_secret).decode()
    body = b'{"type":"codi.qr.payment_received"}'
    message_id = "msg_1"
    timestamp = int(time.time())
    signed = f"{message_id}.{timestamp}.".encode() + body
    signature = base64.b64encode(
        hmac.new(raw_secret, signed, hashlib.sha256).digest()
    ).decode()
    headers = {
        "webhook-id": message_id,
        "webhook-timestamp": str(timestamp),
        "webhook-signature": f"v1,{signature}",
    }

    assert verify_standard_webhook(secret, headers, body)
    assert not verify_standard_webhook(secret, headers, body + b" ")
    assert not verify_standard_webhook(secret, headers, body, now=timestamp + 301)
    assert not verify_standard_webhook(
        secret,
        {**headers, "webhook-signature": "v1,invalid"},
        body,
    )
    assert not verify_standard_webhook(secret, {}, body)
