/** Tope del contrato OpenAPI para `GET /sales` (`limit` ≤ 200). */
export const SALES_LIMIT_MAX = 200;

export function clampSalesLimit(n: number): number {
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(Math.floor(n), SALES_LIMIT_MAX);
}
