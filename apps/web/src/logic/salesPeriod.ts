/** Filtros de listado de ventas (zona America/Mexico_City). */

export type SalesPeriod = "hoy" | "ayer" | "semana";

const MX = "America/Mexico_City";
/** México ya no observa DST; UTC−06 fijo. */
const MX_OFFSET = "-06:00";

export function mxYmd(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MX,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function addDaysYmd(ymd: string, days: number): string {
  const base = new Date(`${ymd}T12:00:00.000${MX_OFFSET}`);
  base.setUTCDate(base.getUTCDate() + days);
  return mxYmd(base);
}

export function dayBoundsIso(ymd: string): { fromIso: string; toIso: string } {
  return {
    fromIso: new Date(`${ymd}T00:00:00.000${MX_OFFSET}`).toISOString(),
    toIso: new Date(`${ymd}T23:59:59.999${MX_OFFSET}`).toISOString(),
  };
}

/** Rango de los últimos `days` días (incluye hoy) en zona México. */
export function lastDaysBounds(
  days: number,
  now: Date = new Date(),
): { fromIso: string; toIso: string; label: string } {
  const today = mxYmd(now);
  const start = addDaysYmd(today, -(Math.max(1, days) - 1));
  return {
    fromIso: dayBoundsIso(start).fromIso,
    toIso: dayBoundsIso(today).toIso,
    label: `${days} días`,
  };
}

export function salesPeriodBounds(
  period: SalesPeriod,
  now: Date = new Date(),
): { fromIso: string; toIso: string; reportPeriod: "today" | "yesterday" | "week"; label: string } {
  const today = mxYmd(now);
  if (period === "hoy") {
    const bounds = dayBoundsIso(today);
    return { ...bounds, reportPeriod: "today", label: "Hoy" };
  }
  if (period === "ayer") {
    const yesterday = addDaysYmd(today, -1);
    const bounds = dayBoundsIso(yesterday);
    return { ...bounds, reportPeriod: "yesterday", label: "Ayer" };
  }
  const start = addDaysYmd(today, -6);
  return {
    fromIso: dayBoundsIso(start).fromIso,
    toIso: dayBoundsIso(today).toIso,
    reportPeriod: "week",
    label: "Semana",
  };
}

export function formatSaleTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("es-MX", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: MX,
    });
  } catch {
    return iso.slice(11, 16);
  }
}

/** Venta CoDi aún sin confirmar / marcada por conciliar. */
export function isPorConciliar(sale: { status: string; payment_method?: string }): boolean {
  const status = sale.status.trim().toLowerCase();
  if (
    status === "unreconciled" ||
    status === "por_conciliar" ||
    status.includes("conciliar")
  ) {
    return true;
  }
  if (status === "pending" || status === "pending_codi" || status === "awaiting_payment") {
    const method = (sale.payment_method ?? "").toLowerCase();
    return method.includes("codi") || method === "pending";
  }
  return false;
}

export function salesSummaryFromTransactions(
  sales: { status: string; payment_method?: string; total_cents: number }[],
): {
  total_cents: number;
  sales_count: number;
  cash_cents: number;
  codi_cents: number;
  card_cents: number;
  por_conciliar_cents: number;
  por_conciliar_count: number;
} {
  const summary = {
    total_cents: 0,
    sales_count: 0,
    cash_cents: 0,
    codi_cents: 0,
    card_cents: 0,
    por_conciliar_cents: 0,
    por_conciliar_count: 0,
  };

  for (const sale of sales) {
    if (isPorConciliar(sale)) {
      summary.por_conciliar_cents += sale.total_cents;
      summary.por_conciliar_count += 1;
    }

    if (sale.status.trim().toLowerCase() !== "paid") continue;
    summary.total_cents += sale.total_cents;
    summary.sales_count += 1;

    const method = (sale.payment_method ?? "").trim().toLowerCase();
    if (method === "cash") summary.cash_cents += sale.total_cents;
    else if (method === "codi") summary.codi_cents += sale.total_cents;
    else if (method === "card") summary.card_cents += sale.total_cents;
  }

  return summary;
}

export function corteCodiSummaryFromTransactions(
  sales: { status: string; payment_method?: string; total_cents: number }[],
): { codi_cents: number; por_conciliar_cents: number; por_conciliar_count: number } {
  const summary = { codi_cents: 0, por_conciliar_cents: 0, por_conciliar_count: 0 };
  for (const sale of sales) {
    if ((sale.payment_method ?? "").trim().toLowerCase() !== "codi") continue;
    const status = sale.status.trim().toLowerCase();
    if (status === "paid") {
      summary.codi_cents += sale.total_cents;
    } else if (
      status === "pending" ||
      status === "pending_codi" ||
      status === "awaiting_payment" ||
      status === "unreconciled" ||
      status === "por_conciliar" ||
      status.includes("conciliar")
    ) {
      summary.por_conciliar_cents += sale.total_cents;
      summary.por_conciliar_count += 1;
    }
  }
  return summary;
}

export function resolveCorteCodiTotals(
  preview: {
    expected_codi_cents?: number | null;
    por_conciliar_cents?: number | null;
  } | null,
  fallback: Pick<
    ReturnType<typeof corteCodiSummaryFromTransactions>,
    "codi_cents" | "por_conciliar_cents"
  > | null,
): { codi_cents: number; por_conciliar_cents: number } {
  return {
    codi_cents: preview?.expected_codi_cents ?? fallback?.codi_cents ?? 0,
    por_conciliar_cents:
      preview?.por_conciliar_cents ?? fallback?.por_conciliar_cents ?? 0,
  };
}

export type SalesListFilter = "todas" | "pagadas" | "por_conciliar" | "fiado";

export function creditStatusLabel(status: string): string {
  const normalized = status.trim().toLowerCase();
  if (normalized === "pending") return "Por cobrar";
  if (normalized === "paid") return "Cobrado";
  return status;
}

export function isCreditPending(status: string): boolean {
  return status.trim().toLowerCase() === "pending";
}

export function isFiadoSale(sale: { payment_method?: string }): boolean {
  const method = (sale.payment_method ?? "").toLowerCase();
  return method.includes("credit") || method.includes("fiado");
}

/** Detail / list status label (fiado stays pendiente until credit is collected). */
export function saleStatusLabel(
  sale: { status: string; payment_method?: string },
  linkedCreditStatus?: string | null,
): string {
  if (isPorConciliar(sale)) return "Por conciliar";
  if (isFiadoSale(sale)) {
    const credit = (linkedCreditStatus ?? "").toLowerCase();
    if (credit === "paid" || credit === "cobrado") return "Fiado cobrado";
    return "Fiado pendiente";
  }
  const status = sale.status.trim().toLowerCase();
  if (status === "paid") return "Pagada";
  return sale.status;
}

/** Paid cash/CoDi/card only — excludes por conciliar and fiado from header totals. */
export function isCountedInSalesTotal(sale: {
  status: string;
  payment_method?: string;
}): boolean {
  const status = sale.status.trim().toLowerCase();
  if (status !== "paid") return false;
  if (isPorConciliar(sale)) return false;
  if (isFiadoSale(sale)) return false;
  return true;
}

export function matchesSalesListFilter(
  sale: { status: string; payment_method?: string },
  filter: SalesListFilter,
): boolean {
  if (filter === "todas") return true;
  if (filter === "fiado") return isFiadoSale(sale);
  if (filter === "por_conciliar") return isPorConciliar(sale);
  // pagadas: cobradas y no pendientes de conciliar (fiado still matches this filter chip)
  const status = sale.status.trim().toLowerCase();
  return status === "paid" && !isPorConciliar(sale);
}

/** Header money/count: on Todas exclude por conciliar + fiado; other filters use visible rows. */
export function salesHeaderTotals(
  sales: { status: string; payment_method?: string; total_cents: number }[],
  filter: SalesListFilter,
): { count: number; total_cents: number; showPorConciliarSuffix: boolean } {
  const visible = sales.filter((sale) => matchesSalesListFilter(sale, filter));
  const counted =
    filter === "todas" ? visible.filter(isCountedInSalesTotal) : visible;
  let total = 0;
  for (const sale of counted) total += sale.total_cents;
  return {
    count: counted.length,
    total_cents: total,
    showPorConciliarSuffix: filter === "todas" || filter === "pagadas",
  };
}

export function paymentMethodIcon(
  method: string,
): "cash-outline" | "qr-code-outline" | "card-outline" | "book-outline" | "ellipse-outline" {
  const value = method.trim().toLowerCase();
  if (value.includes("cash") || value.includes("efectivo")) return "cash-outline";
  if (value.includes("codi") || value.includes("qr")) return "qr-code-outline";
  if (value.includes("card") || value.includes("tarjeta")) return "card-outline";
  if (value.includes("credit") || value.includes("fiado")) return "book-outline";
  return "ellipse-outline";
}

export function paymentMethodLabel(
  method: string,
): "Efectivo" | "CoDi" | "Tarjeta" | "Fiado" | "Otro" {
  const value = method.trim().toLowerCase();
  if (value.includes("cash") || value.includes("efectivo")) return "Efectivo";
  if (value.includes("codi") || value.includes("qr")) return "CoDi";
  if (value.includes("card") || value.includes("tarjeta")) return "Tarjeta";
  if (value.includes("credit") || value.includes("fiado")) return "Fiado";
  return "Otro";
}
