/** Desglose de Efectivo esperado = acumulado al abrir + efectivo de hoy. */

export type CorteBreakdown = {
  accumulatedCents: number;
  todayCents: number;
  totalCents: number;
  hasAccumulation: boolean;
};

export function corteExpectedBreakdown(
  openingCashCents: number,
  expectedCashCents: number,
): CorteBreakdown {
  const accumulatedCents = Math.max(0, openingCashCents);
  const todayCents = expectedCashCents - openingCashCents;
  return {
    accumulatedCents,
    todayCents,
    totalCents: expectedCashCents,
    hasAccumulation: accumulatedCents > 0,
  };
}
