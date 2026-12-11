from decimal import Decimal, InvalidOperation
from typing import Any


def pesos_to_cents(value: Any) -> int:
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError("Monto inválido") from exc
    if not amount.is_finite() or amount < 0:
        raise ValueError("Monto inválido")
    scaled = amount * 100
    if scaled != scaled.to_integral_value():
        raise ValueError("El monto debe tener máximo dos decimales")
    return int(scaled)


def cents_to_pesos(cents: int) -> float:
    return float(Decimal(cents) / 100)
