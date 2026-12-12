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

test("salesPeriodBounds hoy / ayer / semana", () => {
  const fixed = new Date("2026-03-15T18:00:00.000Z"); // 12:00 en MX
  const hoy = salesPeriodBounds("hoy", fixed);
  assert.equal(hoy.reportPeriod, "today");
  assert.ok(hoy.fromIso < hoy.toIso);

  const ayer = salesPeriodBounds("ayer", fixed);
  assert.equal(ayer.reportPeriod, "yesterday");
  assert.ok(ayer.toIso < hoy.fromIso);

  const week = salesPeriodBounds("semana", fixed);
  assert.equal(week.reportPeriod, "week");
  assert.equal(week.fromIso, dayBoundsIso(addDaysYmd("2026-03-15", -6)).fromIso);
  assert.equal(week.toIso, dayBoundsIso("2026-03-15").toIso);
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
