import re


def normalize_mx_phone(value: str) -> str:
    """Normalize a Mexican phone number to +52XXXXXXXXXX.

    Accepts numbers with spaces/dashes, with or without the +52 prefix.
    """
    digits = re.sub(r"\D", "", value)
    if len(digits) == 12 and digits.startswith("52"):
        national = digits[2:]
    elif len(digits) == 10:
        national = digits
    else:
        raise ValueError("El teléfono debe tener 10 dígitos (opcionalmente con +52)")
    return f"+52{national}"


def normalize_optional_mx_phone(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    return normalize_mx_phone(value)
