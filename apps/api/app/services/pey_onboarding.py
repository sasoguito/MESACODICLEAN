from __future__ import annotations

import uuid

from app.core.config import get_settings
from app.core.crypto import mask_secret
from app.models.business import Business
from app.models.payment_intent import PaymentIntent
from app.models.pey_integration import PeyIntegration
from app.schemas.business import BusinessOut, PeyStatus
from app.schemas.pey import (
    PeyGuideStep,
    PeyIntegrationOut,
    PeyOnboardingStatus,
)
from app.services.payment_views import payment_intent_out

PORTAL_FINANCE_URL = "https://portal.pey.mx/finance"
PORTAL_DEVELOPERS_URL = "https://portal.pey.mx/developers"

_STATE_LABELS = {
    "sin_conectar": "Sin conectar",
    "key_guardada": "API key guardada",
    "clabe_pendiente": "CLABE pendiente",
    "clabe_activa": "CLABE activa",
    "webhook_configurado": "Webhook configurado",
    "vinculado": "Vinculado",
}


def integration_out(
    business_id: uuid.UUID,
    integration: PeyIntegration | None,
) -> PeyIntegrationOut:
    if integration is None:
        return PeyIntegrationOut(
            business_id=business_id,
            api_key_configured=False,
            api_key_masked=None,
            clabe_configured=False,
            clabe_masked=None,
            clabe_last4=None,
            account_holder=None,
            bank_entity=None,
            bank_account_id=None,
            pey_api_key_id=None,
            codi_status=None,
            codi_error=None,
            webhook_configured=False,
            webhook_url=None,
            linked=False,
            linked_at=None,
            test_paid_at=None,
            created_at=None,
            updated_at=None,
        )

    settings = get_settings()
    webhook_url = (
        f"{settings.app_base_url.rstrip('/')}/api/webhooks/pey/"
        f"{integration.webhook_token}"
    )
    return PeyIntegrationOut(
        business_id=business_id,
        api_key_configured=bool(integration.api_key_enc),
        api_key_masked=(
            f"pey_****{integration.api_key_last4}" if integration.api_key_last4 else None
        ),
        clabe_configured=bool(integration.bank_account_id and integration.clabe_enc),
        clabe_masked=mask_secret(integration.clabe_last4),
        clabe_last4=integration.clabe_last4,
        account_holder=integration.account_holder,
        bank_entity=integration.bank_entity,
        bank_account_id=integration.bank_account_id,
        pey_api_key_id=integration.pey_api_key_id,
        codi_status=integration.codi_status,
        codi_error=integration.codi_error,
        webhook_configured=bool(integration.webhook_secret_enc),
        webhook_url=webhook_url,
        linked=bool(integration.linked_at or integration.test_paid_at),
        linked_at=integration.linked_at,
        test_paid_at=integration.test_paid_at,
        created_at=integration.created_at,
        updated_at=integration.updated_at,
    )


def onboarding_state(integration: PeyIntegration | None) -> str:
    if integration is None or not integration.api_key_enc:
        return "sin_conectar"
    if integration.test_paid_at is not None or integration.linked_at is not None:
        return "vinculado"
    if not integration.bank_account_id:
        return "key_guardada"
    if (integration.codi_status or "").upper() != "ACTIVE":
        return "clabe_pendiente"
    if not integration.webhook_secret_enc:
        return "clabe_activa"
    return "webhook_configurado"


def _has_api_key(integration: PeyIntegration | None) -> bool:
    return bool(integration and integration.api_key_enc)


def _has_webhook(integration: PeyIntegration | None) -> bool:
    return bool(integration and integration.webhook_secret_enc)


def _clabe_active(integration: PeyIntegration | None) -> bool:
    if integration is None or not integration.bank_account_id:
        return False
    return (integration.codi_status or "").upper() == "ACTIVE"


def is_codi_ready(integration: PeyIntegration | None) -> bool:
    """True ONLY when API key, webhook secret, and ACTIVE CLABE exist.

    Same boolean for owner and employee — no credentials exposed.
    """
    return (
        _has_api_key(integration)
        and _has_webhook(integration)
        and _clabe_active(integration)
    )


def pey_status_for(
    integration: PeyIntegration | None,
) -> PeyStatus:
    """Granular Pey connection status for /auth/me and login payloads."""
    if not _has_api_key(integration):
        return "disconnected"
    if is_codi_ready(integration):
        return "ready"
    status_value = (integration.codi_status or "").upper() if integration else ""
    if (
        integration is not None
        and integration.bank_account_id
        and status_value in ("PENDING", "PROCESSING")
    ):
        return "pending_clabe"
    return "disconnected"



def business_out(
    business: Business,
    integration: PeyIntegration | None = None,
) -> BusinessOut:
    return BusinessOut.model_validate(business).model_copy(
        update={
            "codi_ready": is_codi_ready(integration),
            "pey_status": pey_status_for(integration),
        }
    )


def _step(
    key: str,
    title: str,
    description: str,
    status: str,
    action: str | None = None,
) -> PeyGuideStep:
    return PeyGuideStep(
        key=key,
        title=title,
        description=description,
        status=status,
        action=action,
    )


def build_onboarding_status(
    business_id: uuid.UUID,
    integration: PeyIntegration | None,
    verification_intent: PaymentIntent | None,
) -> PeyOnboardingStatus:
    state = onboarding_state(integration)
    api_key_configured = bool(integration and integration.api_key_enc)
    codi_status = (integration.codi_status or "").upper() if integration else ""
    clabe_active = codi_status == "ACTIVE"
    clabe_error = codi_status == "ERROR"
    webhook_configured = bool(integration and integration.webhook_secret_enc)
    linked = state == "vinculado"

    if state == "sin_conectar":
        title = "Activa tus cobros digitales"
        message = (
            "Crea tu cuenta de pago en Pey y pega tu API key. El dinero de cada "
            "venta llega directo a tu cuenta: MESA nunca lo toca."
        )
        next_step: str | None = "api_key"
    elif state == "key_guardada":
        title = "API key guardada"
        message = (
            "Ahora registra la CLABE donde quieres recibir los cobros CoDi. "
            "MESA valida los 18 dígitos antes de enviarla a Pey."
        )
        next_step = "clabe"
    elif state == "clabe_pendiente":
        title = "CLABE en revisión"
        message = (
            "Pey está validando tu CLABE con Banxico. Puede tardar hasta 5 días "
            "hábiles. También puedes verificar la conexión con un pago de $0.01 "
            "usando la cuenta de pruebas."
        )
        if clabe_error and integration and integration.codi_error:
            title = "La CLABE necesita corrección"
            message = f"Pey rechazó la CLABE: {integration.codi_error}"
        next_step = "clabe"
    elif state == "clabe_activa":
        title = "CLABE activa"
        message = (
            "Tu cuenta ya recibe CoDi. Copia la URL del webhook en Pey y pega "
            "aquí el secreto whsec_ para confirmar pagos al instante."
        )
        next_step = "webhook"
    elif state == "webhook_configurado":
        title = "Webhook listo"
        message = (
            "Haz la prueba de $0.01 con la cuenta de pruebas de Pey. Al "
            "confirmarse el pago, MESA marcará la vinculación como completa. "
            "Ese monto no se devuelve."
        )
        next_step = "verificar"
    else:
        title = "Cobros digitales vinculados"
        message = (
            "Todo listo: ya puedes cobrar con CoDi y verificar cada pago con "
            "webhook o consulta directa a Pey."
        )
        next_step = None

    steps = [
        _step(
            "cuenta_pey",
            "Crea tu cuenta de pago en Pey",
            "Abre el portal de Pey y elige una cuenta CoDi a tu nombre.",
            "done" if api_key_configured else "current",
            None if api_key_configured else "abrir_portal",
        ),
        _step(
            "api_key",
            "Pega tu API key",
            "Se guarda cifrada en el servidor y solo se muestra enmascarada.",
            "done" if api_key_configured else "pending",
            None if api_key_configured else "guardar_api_key",
        ),
        _step(
            "clabe",
            "Registra tu CLABE",
            "18 dígitos con dígito verificador, titular y tipo de persona.",
            (
                "done"
                if clabe_active
                else "error"
                if clabe_error
                else "current"
                if api_key_configured
                else "pending"
            ),
            None if clabe_active else "registrar_clabe",
        ),
        _step(
            "webhook",
            "Conecta el webhook",
            "Pega la URL única de MESA en Pey y guarda el secreto whsec_.",
            (
                "done"
                if webhook_configured
                else "current"
                if clabe_active
                else "pending"
            ),
            None if webhook_configured else "configurar_webhook",
        ),
        _step(
            "verificar",
            "Verifica con $0.01",
            "Genera un QR real de un centavo y confírmalo desde tu app bancaria.",
            (
                "done"
                if linked
                else "current"
                if webhook_configured
                else "pending"
            ),
            None if linked else "probar_001",
        ),
    ]

    return PeyOnboardingStatus(
        state=state,
        state_label=_STATE_LABELS[state],
        next_step=next_step,
        title=title,
        message=message,
        portal_finance_url=PORTAL_FINANCE_URL,
        portal_developers_url=PORTAL_DEVELOPERS_URL,
        pey=integration_out(business_id, integration),
        steps=steps,
        verification_intent=(
            payment_intent_out(verification_intent)
            if verification_intent is not None
            else None
        ),
    )
