import type { SaleOut } from "../api/types.ts";
import { isCountedInSalesTotal } from "./salesPeriod.ts";

export type ChartPoint = { label: string; value: number; highlight?: boolean; key?: string };

const WEEKDAY_LABELS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;

function confirmedPaidSales(sales: SaleOut[]): SaleOut[] {
  return activeSales(sales).filter(isCountedInSalesTotal);
}

/** Venta anulada / cancelada — no entra a gráficas. */
export function isSaleVoided(sale: { status: string }): boolean {
  const status = sale.status.trim().toLowerCase();
  return (
    status.includes("anul") ||
    status.includes("void") ||
    status.includes("cancel") ||
    status === "refunded" ||
    status === "reversed"
  );
}

export function activeSales(sales: SaleOut[]): SaleOut[] {
  return sales.filter((sale) => !isSaleVoided(sale));
}

/** Partes de fecha/hora en la zona del negocio (no la del teléfono). */
export function zonedParts(
  iso: string,
  timezone: string,
): { ymd: string; weekday: number; hour: number } {
  const date = new Date(iso);
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const weekdayName = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
  }).format(date);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekday = map[weekdayName] ?? 0;
  const hourRaw = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    hourCycle: "h23",
  }).format(date);
  const hour = Number.parseInt(hourRaw, 10);
  return { ymd, weekday, hour: Number.isFinite(hour) ? hour : 0 };
}

export function byWeekday(sales: SaleOut[], timezone: string): ChartPoint[] {
  const totals = Array.from({ length: 7 }, () => 0);
  for (const sale of activeSales(sales)) {
    const { weekday } = zonedParts(sale.created_at, timezone);
    totals[weekday]! += sale.total_cents;
  }
  const max = Math.max(0, ...totals);
  return WEEKDAY_LABELS.map((label, index) => ({
    key: String(index),
    label,
    value: totals[index]!,
    highlight: max > 0 && totals[index] === max,
  }));
}

export function byHour(sales: SaleOut[], timezone: string): ChartPoint[] {
  const totals = Array.from({ length: 24 }, () => 0);
  for (const sale of activeSales(sales)) {
    const { hour } = zonedParts(sale.created_at, timezone);
    if (hour >= 0 && hour < 24) totals[hour]! += sale.total_cents;
  }
  const max = Math.max(0, ...totals);
  // Ventana típica de puesto: 6–22; si hay ventas fuera, se amplía.
  let start = 6;
  let end = 22;
  for (let h = 0; h < 24; h += 1) {
    if (totals[h]! > 0) {
      start = Math.min(start, h);
      end = Math.max(end, h);
    }
  }
  const points: ChartPoint[] = [];
  for (let h = start; h <= end; h += 1) {
    points.push({
      key: String(h),
      label: `${h}`,
      value: totals[h]!,
      highlight: max > 0 && totals[h] === max,
    });
  }
  return points;
}

export function byStall(
  sales: SaleOut[],
  stallNames: Record<string, string> = {},
): ChartPoint[] {
  const totals = new Map<string, number>();
  for (const sale of activeSales(sales)) {
    totals.set(sale.stall_id, (totals.get(sale.stall_id) ?? 0) + sale.total_cents);
  }
  const entries = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  const max = entries[0]?.[1] ?? 0;
  return entries.map(([stallId, value]) => ({
    key: stallId,
    label: stallNames[stallId] ?? "Puesto",
    value,
    highlight: max > 0 && value === max,
  }));
}

export function bestDay(
  sales: SaleOut[],
  timezone: string,
): { label: string; value: number; weekday: number } | null {
  const points = byWeekday(confirmedPaidSales(sales), timezone);
  if (points.every((point) => point.value === 0)) return null;
  let best = points[0]!;
  for (const point of points) {
    if (point.value > best.value) best = point;
  }
  return {
    label: best.label,
    value: best.value,
    weekday: Number(best.key ?? 0),
  };
}

/** Totales por día YMD (últimos N días) para mini gráfica. */
export function byRecentDays(
  sales: SaleOut[],
  timezone: string,
  days: number,
  now: Date = new Date(),
): ChartPoint[] {
  const totals = new Map<string, number>();
  for (const sale of confirmedPaidSales(sales)) {
    const { ymd } = zonedParts(sale.created_at, timezone);
    totals.set(ymd, (totals.get(ymd) ?? 0) + sale.total_cents);
  }
  const points: ChartPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const cursor = new Date(now.getTime() - i * 86400000);
    const ymd = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(cursor);
    const weekdayName = new Intl.DateTimeFormat("es-MX", {
      timeZone: timezone,
      weekday: "short",
    }).format(cursor);
    const value = totals.get(ymd) ?? 0;
    points.push({ key: ymd, label: weekdayName.replace(".", ""), value });
  }
  const max = Math.max(0, ...points.map((point) => point.value));
  return points.map((point) => ({ ...point, highlight: max > 0 && point.value === max }));
}
