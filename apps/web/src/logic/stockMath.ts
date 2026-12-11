/** Línea de venta para descontar inventario local. */
export type SaleStockLine = { product_id: string; quantity: number };

/**
 * Descuenta cantidades vendidas del mapa de stock.
 * - Nunca baja de 0.
 * - Productos ausentes en el mapa quedan sin cambio (no se agregan claves).
 */
export function applySaleToStock(
  stockMap: Record<string, number>,
  lines: readonly SaleStockLine[],
): Record<string, number> {
  const next: Record<string, number> = { ...stockMap };
  for (const line of lines) {
    if (!(line.product_id in next)) continue;
    const qty = Number.isFinite(line.quantity) ? Math.max(0, Math.floor(line.quantity)) : 0;
    next[line.product_id] = Math.max(0, Math.floor(next[line.product_id]) - qty);
  }
  return next;
}
