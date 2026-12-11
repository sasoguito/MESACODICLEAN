_WEIGHTS = (3, 7, 1) * 6


def normalize_clabe(value: str) -> str:
    return value.strip().replace(" ", "").replace("-", "")


def clabe_check_digit(clabe: str) -> int:
    if len(clabe) != 18 or not clabe.isdigit():
        raise ValueError("La CLABE debe tener 18 dígitos")
    total = sum(
        int(digit) * _WEIGHTS[index]
        for index, digit in enumerate(clabe[:17])
    )
    return (10 - total % 10) % 10


def is_valid_clabe(clabe: str) -> bool:
    if len(clabe) != 18 or not clabe.isdigit():
        return False
    return clabe_check_digit(clabe) == int(clabe[17])
