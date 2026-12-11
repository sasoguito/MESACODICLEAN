from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.money import cents_to_pesos, pesos_to_cents


class PeyError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        request_id: str | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.request_id = request_id


@dataclass(frozen=True)
class PeyQr:
    id: str
    qr_string: str
    qr_image_base64: str | None


@dataclass(frozen=True)
class PeyBankAccount:
    id: str
    codi_status: str
    error_message: str | None


@dataclass(frozen=True)
class PeyTransaction:
    id: str
    status: str
    amount_cents: int
    date_paid: int | None
    description: str | None
    payload: dict[str, Any]
    tracking_key: str | None = None


def stringify_metadata(raw: Any) -> dict[str, str]:
    """Pey metadata values are always strings per OpenAPI v2026-10-20."""
    if not isinstance(raw, dict):
        return {}
    return {str(key): str(value) for key, value in raw.items()}


def _parse_transaction(item: dict[str, Any]) -> PeyTransaction:
    transaction_id = item.get("id")
    status = item.get("status")
    if not isinstance(transaction_id, str) or not isinstance(status, str):
        raise PeyError(
            200,
            "PEY_RESPUESTA_INVALIDA",
            "Pey devolvió una transacción inválida",
        )
    try:
        amount_cents = pesos_to_cents(item.get("amount"))
    except ValueError as exc:
        raise PeyError(
            200,
            "PEY_RESPUESTA_INVALIDA",
            "Pey devolvió un monto inválido",
        ) from exc
    date_paid = item.get("datePaid")
    description = item.get("description")
    tracking_raw = item.get("trackingKey")
    tracking_key = str(tracking_raw) if tracking_raw is not None else None
    # Normalize metadata in a copy so callers never see non-str values.
    payload = dict(item)
    if "metadata" in payload:
        payload["metadata"] = stringify_metadata(payload.get("metadata"))
    return PeyTransaction(
        id=transaction_id,
        status=status,
        amount_cents=amount_cents,
        date_paid=(int(date_paid) if isinstance(date_paid, (int, float)) else None),
        description=str(description) if description is not None else None,
        payload=payload,
        tracking_key=tracking_key,
    )


class PeyClient:
    def __init__(
        self,
        *,
        base_url: str,
        timeout: float = 15.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.transport = transport

    async def _request(
        self,
        method: str,
        path: str,
        *,
        api_key: str,
        payload: dict[str, Any] | None = None,
        params: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Accept": "application/json",
        }
        try:
            async with httpx.AsyncClient(
                base_url=self.base_url,
                timeout=self.timeout,
                transport=self.transport,
            ) as client:
                response = await client.request(
                    method,
                    path,
                    headers=headers,
                    json=payload,
                    params=params,
                )
        except httpx.HTTPError as exc:
            raise PeyError(
                0,
                "PEY_NO_DISPONIBLE",
                "No se pudo conectar con Pey",
            ) from exc

        if response.status_code >= 400:
            code = "PEY_ERROR"
            message = "Pey rechazó la solicitud"
            request_id: str | None = None
            try:
                data = response.json()
            except ValueError:
                data = {}
            if isinstance(data, dict):
                error = data.get("error")
                if isinstance(error, dict):
                    code = str(error.get("type") or code)
                    message = str(error.get("message") or message)
                    raw_request_id = error.get("requestId")
                    if raw_request_id is not None:
                        request_id = str(raw_request_id)
            raise PeyError(
                response.status_code,
                code,
                message,
                request_id,
            )

        try:
            data = response.json()
        except ValueError as exc:
            raise PeyError(
                response.status_code,
                "PEY_RESPUESTA_INVALIDA",
                "Pey devolvió una respuesta inválida",
            ) from exc
        if not isinstance(data, dict):
            raise PeyError(
                response.status_code,
                "PEY_RESPUESTA_INVALIDA",
                "Pey devolvió una respuesta inválida",
            )
        return data

    async def create_codi_qr(
        self,
        *,
        api_key: str,
        amount_cents: int,
        concept: str,
        num_ref: str,
        expiration_seconds: int,
        bank_account_id: str | None = None,
        metadata: dict[str, str] | None = None,
        generate_image: bool = False,
    ) -> PeyQr:
        body: dict[str, Any] = {
            "amount": cents_to_pesos(amount_cents),
            "concept": concept[:40],
            "expiration": expiration_seconds,
            "numRef": num_ref,
            "generateImage": generate_image,
        }
        if bank_account_id:
            body["bankAccountId"] = bank_account_id
        if metadata:
            body["metadata"] = metadata
        data = await self._request(
            "POST",
            "/codi/qr",
            api_key=api_key,
            payload=body,
        )
        qr_id = data.get("id")
        qr_string = data.get("qrString")
        if not isinstance(qr_id, str) or not isinstance(qr_string, str):
            raise PeyError(
                201,
                "PEY_RESPUESTA_INVALIDA",
                "Pey no devolvió el QR esperado",
            )
        qr_image = data.get("qrImage")
        return PeyQr(
            id=qr_id,
            qr_string=qr_string,
            qr_image_base64=qr_image if isinstance(qr_image, str) else None,
        )

    async def register_bank_account(
        self,
        *,
        api_key: str,
        alias: str,
        name: str,
        clabe: str,
        entity: str,
        tax_id: str | None = None,
    ) -> PeyBankAccount:
        body: dict[str, Any] = {
            "alias": alias,
            "name": name,
            "clabe": clabe,
            "entity": entity,
        }
        if tax_id:
            body["taxId"] = tax_id
        data = await self._request(
            "POST",
            "/bank-account",
            api_key=api_key,
            payload=body,
        )
        account_id = data.get("id")
        codi_status = data.get("codiStatus")
        if not isinstance(account_id, str) or not isinstance(codi_status, str):
            raise PeyError(
                200,
                "PEY_RESPUESTA_INVALIDA",
                "Pey no devolvió la cuenta bancaria esperada",
            )
        error_message = data.get("errorMessage")
        return PeyBankAccount(
            id=account_id,
            codi_status=codi_status,
            error_message=(
                str(error_message) if error_message is not None else None
            ),
        )

    async def get_bank_account(
        self,
        *,
        api_key: str,
        bank_account_id: str,
    ) -> PeyBankAccount:
        data = await self._request(
            "GET",
            f"/bank-account/{bank_account_id}",
            api_key=api_key,
        )
        codi_status = data.get("codiStatus")
        if not isinstance(codi_status, str):
            raise PeyError(
                200,
                "PEY_RESPUESTA_INVALIDA",
                "Pey no devolvió el estado de la cuenta",
            )
        error_message = data.get("errorMessage")
        return PeyBankAccount(
            id=bank_account_id,
            codi_status=codi_status,
            error_message=(
                str(error_message) if error_message is not None else None
            ),
        )

    async def list_codi_qr_transactions(
        self,
        *,
        api_key: str,
        qr_id: str,
    ) -> list[PeyTransaction]:
        data = await self._request(
            "GET",
            f"/transaction/codi/qr/{qr_id}",
            api_key=api_key,
        )
        items = data.get("items")
        if not isinstance(items, list):
            raise PeyError(
                200,
                "PEY_RESPUESTA_INVALIDA",
                "Pey no devolvió las transacciones del QR",
            )

        transactions: list[PeyTransaction] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            try:
                transactions.append(_parse_transaction(item))
            except PeyError:
                continue
        return transactions

    async def get_transaction(
        self,
        *,
        api_key: str,
        transaction_id: str,
    ) -> PeyTransaction:
        data = await self._request(
            "GET",
            f"/transaction/{transaction_id}",
            api_key=api_key,
        )
        return _parse_transaction(data)


def get_pey_client() -> PeyClient:
    settings = get_settings()
    return PeyClient(
        base_url=settings.pey_api_base_url,
        timeout=settings.pey_timeout_seconds,
    )
