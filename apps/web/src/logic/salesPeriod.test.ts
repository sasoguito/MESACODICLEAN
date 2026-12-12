import assert from "node:assert/strict";
import test from "node:test";

import {
  addDaysYmd,
  corteCodiSummaryFromTransactions,
  creditStatusLabel,
  dayBoundsIso,
  formatSaleTime,
  isCountedInSalesTotal,
  isPorConciliar,
  matchesSalesListFilter,
  paymentMethodIcon,
  paymentMethodLabel,
  resolveCorteCodiTotals,
  saleStatusLabel,
  salesHeaderTotals,
  salesPeriodBounds,
  salesSummaryFromTransactions,
} from "./salesPeriod.ts";

test("salesPeriodBounds usa el mismo rango Hoy / últimos 7 / últimos 30 días", () => {
  const fixed = new Date("2026-03-15T18:00:00.000Z"); // 12:00 en MX
  const hoy = salesPeriodBounds("hoy", fixed);
  assert.equal(hoy.reportPeriod, "today");
  assert.equal(hoy.fromDate, "2026-03-15");
  assert.equal(hoy.toDate, "2026-03-15");
  assert.deepEqual(
    { fromIso: hoy.fromIso, toIso: hoy.toIso },
    dayBoundsIso("2026-03-15"),
  );

  const last7 = salesPeriodBounds("7dias", fixed);
  assert.equal(last7.reportPeriod, "custom");
  assert.equal(last7.label, "Últimos 7 días");
  assert.equal(last7.fromDate, addDaysYmd("2026-03-15", -6));
  assert.equal(last7.toDate, hoy.toDate);
  assert.equal(last7.fromIso, dayBoundsIso(last7.fromDate).fromIso);
  assert.equal(last7.toIso, hoy.toIso);

  const last30 = salesPeriodBounds("30dias", fixed);
  assert.equal(last30.reportPeriod, "custom");
  assert.equal(last30.label, "Últimos 30 días");
  assert.equal(last30.fromDate, addDaysYmd("2026-03-15", -29));
  assert.equal(last30.toDate, hoy.toDate);
  assert.equal(last30.fromIso, dayBoundsIso(last30.fromDate).fromIso);
  assert.equal(last30.toIso, hoy.toIso);
});

test("encabezado y métricas suman las mismas ventas visibles en Hoy/7/30", () => {
  const fixed = new Date("2026-03-15T18:00:00.000Z");
  const sales = [
    { status: "paid", payment_method: "cash", total_cents: 4500, created_at: "2026-03-15T18:00:00Z" },
    { status: "paid", payment_method: "codi", total_cents: 3000, created_at: "2026-03-09T18:00:00Z" },
    { status: "paid", payment_method: "cash", total_cents: 2000, created_at: "2026-02-15T18:00:00Z" },
  ];

  for (const period of ["hoy", "7dias", "30dias"] as const) {
    const bounds = salesPeriodBounds(period, fixed);
    const visible = sales.filter((sale) => {
      const createdAt = Date.parse(sale.created_at);
      return createdAt >= Date.parse(bounds.fromIso) && createdAt <= Date.parse(bounds.toIso);
    });
    const header = salesHeaderTotals(visible, "todas");
    const metrics = salesSummaryFromTransactions(visible);
    assert.equal(header.count, metrics.sales_count);
    assert.equal(header.total_cents, metrics.total_cents);
  }
});

test("isPorConciliar / paymentMethodIcon / formatSaleTime", () => {
  assert.equal(isPorConciliar({ status: "por_conciliar", payment_method: "codi" }), true);
  assert.equal(isPorConciliar({ status: "UNRECONCILED", payment_method: "codi" }), true);
  assert.equal(isPorConciliar({ status: "paid", payment_method: "codi" }), false);
  assert.equal(isPorConciliar({ status: "pending", payment_method: "codi" }), true);
  assert.equal(paymentMethodIcon("cash"), "cash-outline");
  assert.equal(paymentMethodIcon("CoDi"), "qr-code-outline");
  assert.equal(paymentMethodLabel("cash"), "Efectivo");
  assert.equal(paymentMethodLabel("CoDi"), "CoDi");
  assert.equal(paymentMethodLabel("tarjeta"), "Tarjeta");
  assert.equal(paymentMethodLabel("fiado"), "Fiado");
  assert.equal(paymentMethodLabel("credit"), "Fiado");
  assert.match(formatSaleTime("2026-03-15T18:30:00.000Z"), /^\d{2}:\d{2}$/);
});

test("matchesSalesListFilter todas / pagadas / por conciliar / fiado", () => {
  const paid = { status: "paid", payment_method: "cash" };
  const credit = { status: "paid", payment_method: "credit" };
  const pending = { status: "por_conciliar", payment_method: "codi" };
  assert.equal(matchesSalesListFilter(paid, "todas"), true);
  assert.equal(matchesSalesListFilter(paid, "pagadas"), true);
  assert.equal(matchesSalesListFilter(pending, "pagadas"), false);
  assert.equal(matchesSalesListFilter(pending, "por_conciliar"), true);
  assert.equal(matchesSalesListFilter(credit, "fiado"), true);
  assert.equal(matchesSalesListFilter(paid, "fiado"), false);
});

test("saleStatusLabel: fiado pendiente vs pagada", () => {
  assert.equal(
    saleStatusLabel({ status: "paid", payment_method: "credit" }),
    "Fiado pendiente",
  );
  assert.equal(
    saleStatusLabel({ status: "paid", payment_method: "credit" }, "paid"),
    "Fiado cobrado",
  );
  assert.equal(saleStatusLabel({ status: "paid", payment_method: "cash" }), "Pagada");
  assert.equal(
    saleStatusLabel({ status: "por_conciliar", payment_method: "codi" }),
    "Por conciliar",
  );
});

test("isCountedInSalesTotal excludes por conciliar and fiado", () => {
  assert.equal(isCountedInSalesTotal({ status: "paid", payment_method: "cash" }), true);
  assert.equal(isCountedInSalesTotal({ status: "paid", payment_method: "codi" }), true);
  assert.equal(isCountedInSalesTotal({ status: "paid", payment_method: "credit" }), false);
  assert.equal(
    isCountedInSalesTotal({ status: "por_conciliar", payment_method: "codi" }),
    false,
  );
});

test("salesHeaderTotals Todas excludes pending and fiado; filter chips sum visible", () => {
  const sales = [
    { status: "paid", payment_method: "cash", total_cents: 1000 },
    { status: "paid", payment_method: "credit", total_cents: 500 },
    { status: "por_conciliar", payment_method: "codi", total_cents: 200 },
  ];
  const todas = salesHeaderTotals(sales, "todas");
  assert.equal(todas.count, 1);
  assert.equal(todas.total_cents, 1000);
  assert.equal(todas.showPorConciliarSuffix, true);

  const fiado = salesHeaderTotals(sales, "fiado");
  assert.equal(fiado.count, 1);
  assert.equal(fiado.total_cents, 500);
  assert.equal(fiado.showPorConciliarSuffix, false);

  const pending = salesHeaderTotals(sales, "por_conciliar");
  assert.equal(pending.count, 1);
  assert.equal(pending.total_cents, 200);
});

test("salesSummaryFromTransactions matches Corte CoDi and reports conciliation separately", () => {
  const summary = salesSummaryFromTransactions([
    { status: "paid", payment_method: "codi", total_cents: 12345 },
    { status: "paid", payment_method: "cash", total_cents: 700 },
    { status: "por_conciliar", payment_method: "codi", total_cents: 9999 },
    { status: "pending", payment_method: "codi", total_cents: 5000 },
    { status: "unreconciled", payment_method: "codi", total_cents: 2500 },
  ]);
  const cutPreviewExpectedCodiCents = 12345;

  assert.equal(summary.codi_cents, cutPreviewExpectedCodiCents);
  assert.equal(summary.total_cents, 13045);
  assert.equal(summary.sales_count, 2);
  assert.equal(summary.por_conciliar_cents, 17499);
  assert.equal(summary.por_conciliar_count, 3);
});

test("Corte fallback sums only paid CoDi and pending CoDi, excluding Fiados and other methods", () => {
  const summary = corteCodiSummaryFromTransactions([
    { status: "paid", payment_method: "codi", total_cents: 5 },
    { status: "pending", payment_method: "codi", total_cents: 1 },
    { status: "pending", payment_method: "credit", total_cents: 4000 },
    { status: "PENDING", payment_method: "credit", total_cents: 1 },
    { status: "por_conciliar", payment_method: "cash", total_cents: 2000 },
    { status: "paid", payment_method: "cash", total_cents: 31500 },
  ]);

  assert.deepEqual(summary, {
    codi_cents: 5,
    por_conciliar_cents: 1,
    por_conciliar_count: 1,
  });
  assert.equal(
    corteCodiSummaryFromTransactions([
      { status: "UNRECONCILED", payment_method: "CoDi", total_cents: 1 },
    ]).por_conciliar_cents,
    1,
  );
  assert.deepEqual(
    resolveCorteCodiTotals(null, summary),
    { codi_cents: 5, por_conciliar_cents: 1 },
  );
  assert.deepEqual(
    resolveCorteCodiTotals(
      { expected_codi_cents: 5, por_conciliar_cents: 1 },
      { codi_cents: 6001, por_conciliar_cents: 6001 },
    ),
    { codi_cents: 5, por_conciliar_cents: 1 },
  );
});

test("creditStatusLabel translates pending credits", () => {
  assert.equal(creditStatusLabel("pending"), "Por cobrar");
  assert.equal(creditStatusLabel("PENDING"), "Por cobrar");
  assert.equal(creditStatusLabel(" Pending "), "Por cobrar");
  assert.equal(creditStatusLabel("paid"), "Cobrado");
});
