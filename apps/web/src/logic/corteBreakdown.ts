/**
 * Desglose honesto de Efectivo esperado:
 * Fondo + Efectivo de hoy + Acumulado de días anteriores sin corte.
 */

export type CorteBreakdown = {
  fondoCents: number;
  todayCents: number;
  priorCents: number;
  totalCents: number;
  hasPrior: boolean;
  hasFondo: boolean;
};

export function corteExpectedBreakdown(
  openingCashCents: number,
  todayCashCents: number,
  priorCashCents: number,
  expectedCashCents: number,
): CorteBreakdown {
  const fondoCents = Math.max(0, openingCashCents);
  const todayCents = todayCashCents;
  const priorCents = priorCashCents;
  return {
    fondoCents,
    todayCents,
    priorCents,
    totalCents: expectedCashCents,
    hasPrior: priorCents !== 0,
    hasFondo: fondoCents > 0,
  };
}
