const STALE_MS = 2 * 60 * 1000;

/** Limita cantidad al inventario; si `stale`, no bloquea (el servidor decide). */
export function capQuantity(
  qty: number,
  stock: number | null | undefined,
  stale: boolean,
): number {
  const safe = Math.max(0, Math.floor(qty));
  if (stale || stock == null || !Number.isFinite(stock)) return safe;
  return Math.min(safe, Math.max(0, Math.floor(stock)));
}

export function isStockStale(fetchedAt: number | null, now: number = Date.now()): boolean {
  if (fetchedAt == null) return true;
  return now - fetchedAt > STALE_MS;
}

export function stockMapFromLevels(
  levels: { product_id: string; quantity: number }[],
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const level of levels) {
    map[level.product_id] = (map[level.product_id] ?? 0) + level.quantity;
  }
  return map;
}
