import type { NotificationOut, ProductOut, StockLevelOut } from "../api/types.ts";

/** Umbral alineado a backend stock_alerts (stock_low ≤ 5). */
export const STOCK_LOW_THRESHOLD = 5;

export type StockAlertFilterInput = {
  products: Pick<ProductOut, "id" | "name">[];
  stockLevels: Pick<StockLevelOut, "product_id" | "quantity">[];
  lowThreshold?: number;
};

function normalizeName(value: string): string {
  return value.trim().toLowerCase();
}

function qtyByProductId(
  stockLevels: Pick<StockLevelOut, "product_id" | "quantity">[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const level of stockLevels) {
    map.set(level.product_id, (map.get(level.product_id) ?? 0) + level.quantity);
  }
  return map;
}

function matchProductId(
  note: Pick<NotificationOut, "title" | "body">,
  products: Pick<ProductOut, "id" | "name">[],
): string | null {
  const haystack = `${note.title}\n${note.body ?? ""}`.toLowerCase();
  let best: { id: string; len: number } | null = null;
  for (const product of products) {
    const name = normalizeName(product.name);
    if (name.length < 2) continue;
    if (!haystack.includes(name)) continue;
    if (!best || name.length > best.len) best = { id: product.id, len: name.length };
  }
  return best?.id ?? null;
}

function isSoldOutAlert(note: Pick<NotificationOut, "trigger" | "title">): boolean {
  if (note.trigger === "product_sold_out" || note.trigger === "stock_out") return true;
  return /^se acabaron\b/i.test(note.title.trim());
}

function isLowStockAlert(note: Pick<NotificationOut, "trigger" | "title">): boolean {
  if (note.trigger === "stock_low") return true;
  return /^quedan\b/i.test(note.title.trim());
}

/**
 * Oculta avisos de agotado/bajo stock cuando el inventario actual ya los resolvió.
 * Otras notificaciones pasan intactas.
 */
export function filterResolvedStockAlerts<T extends Pick<NotificationOut, "trigger" | "title" | "body">>(
  notes: T[],
  input: StockAlertFilterInput,
): T[] {
  const lowThreshold = input.lowThreshold ?? STOCK_LOW_THRESHOLD;
  const qtyMap = qtyByProductId(input.stockLevels);

  return notes.filter((note) => {
    const soldOut = isSoldOutAlert(note);
    const low = isLowStockAlert(note);
    if (!soldOut && !low) return true;

    const productId = matchProductId(note, input.products);
    if (!productId) return true;

    const qty = qtyMap.get(productId) ?? 0;
    if (soldOut) return qty <= 0;
    return qty <= lowThreshold;
  });
}
