import type { SaleOut } from "../api/types.ts";
import { formatCents } from "./money.ts";
import { activeSales } from "./salesAnalytics.ts";

/** Venta más reciente del día (no anulada), o null. */
export function latestActiveSale(sales: SaleOut[]): SaleOut | null {
  const active = activeSales(sales);
  if (active.length === 0) return null;
  let best = active[0]!;
  for (let i = 1; i < active.length; i += 1) {
    const sale = active[i]!;
    if (Date.parse(sale.created_at) > Date.parse(best.created_at)) best = sale;
  }
  return best;
}

/** "hace X min" / "hace 1 h" a partir de created_at ISO. */
export function minutesAgoLabel(iso: string, nowMs: number): string {
  const created = Date.parse(iso);
  if (!Number.isFinite(created)) return "hace un momento";
  const mins = Math.max(0, Math.floor((nowMs - created) / 60_000));
  if (mins < 1) return "hace un momento";
  if (mins === 1) return "hace 1 min";
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours === 1) return "hace 1 h";
  return `hace ${hours} h`;
}

/** Línea Supervisar: "Última venta: hace X min · $Y". */
export function lastSaleLine(sale: SaleOut, nowMs: number): string {
  return `Última venta: ${minutesAgoLabel(sale.created_at, nowMs)} · ${formatCents(sale.total_cents)}`;
}
