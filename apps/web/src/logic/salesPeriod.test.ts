import assert from "node:assert/strict";
import test from "node:test";

import {
  addDaysYmd,
  dayBoundsIso,
  formatSaleTime,
  isPorConciliar,
  matchesSalesListFilter,
  paymentMethodIcon,
  paymentMethodLabel,
  salesPeriodBounds,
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
