/** Motivo obligatorio cuando el contado no cuadra con el esperado. */
export function cutReasonRequired(
  countedCashCents: number | null,
  expectedCashCents: number,
): boolean {
  if (countedCashCents === null) return false;
  return countedCashCents !== expectedCashCents;
}

export function validateCutReason(
  countedCashCents: number | null,
  expectedCashCents: number,
  reason: string,
): { ok: true } | { ok: false; error: string } {
  if (!cutReasonRequired(countedCashCents, expectedCashCents)) {
    return { ok: true };
  }
  if (reason.trim().length < 2) {
    return { ok: false, error: "Escribe el motivo de la diferencia." };
  }
  return { ok: true };
}
