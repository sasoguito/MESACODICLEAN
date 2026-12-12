import assert from "node:assert/strict";
import test from "node:test";

import type { SaleOut } from "../api/types.ts";
import {
  activeSales,
  bestDay,
  byHour,
  byRecentDays,
  byWeekday,
  isSaleVoided,
  zonedParts,
} from "./salesAnalytics.ts";

const TZ = "America/Mexico_City";

function sale(partial: Partial<SaleOut> & Pick<SaleOut, "id" | "created_at" | "total_cents">): SaleOut {
  return {
    stall_id: "stall-1",
    day_session_id: "day-1",
    folio: "1",
    status: "completed",
    payment_method: "cash",
    amount_received_cents: partial.total_cents,
    change_cents: 0,
    items: [],
    ...partial,
  };
}

test("excluye ventas anuladas", () => {
  const list = [
    sale({ id: "1", created_at: "2026-12-06T18:00:00.000Z", total_cents: 1000, status: "completed" }),
    sale({ id: "2", created_at: "2026-12-06T18:00:00.000Z", total_cents: 5000, status: "anulada" }),
  ];
  assert.equal(isSaleVoided(list[1]!), true);
  assert.equal(activeSales(list).length, 1);
});

test("zona: 23:30 CDMX cae en el día local correcto aunque UTC sea al día siguiente", () => {
  // 2026-12-05 23:30 America/Mexico_City (sábado) = 2026-12-06 05:30 UTC
  const iso = "2026-12-06T05:30:00.000Z";
  const parts = zonedParts(iso, TZ);
  assert.equal(parts.ymd, "2026-12-05");
  assert.equal(parts.hour, 23);
  assert.equal(parts.weekday, 6);
});

test("byWeekday marca el sábado con venta local", () => {
  const list = [
    sale({
      id: "1",
      created_at: "2026-12-06T05:30:00.000Z",
      total_cents: 125000,
      status: "paid",
    }),
  ];
  const points = byWeekday(list, TZ);
  const sat = points.find((point) => point.label === "Sáb");
  assert.ok(sat);
  assert.equal(sat!.value, 125000);
  assert.equal(sat!.highlight, true);
  const best = bestDay(list, TZ);
  assert.equal(best?.label, "Sáb");
  assert.equal(best?.value, 125000);
});

test("semana sin ventas", () => {
  const points = byWeekday([], TZ);
  assert.equal(points.length, 7);
  assert.ok(points.every((point) => point.value === 0));
  assert.equal(bestDay([], TZ), null);
});

test("Tu mejor día y la gráfica suman solo ventas pagadas, no CoDi por conciliar ni fiados", () => {
  const list = [
    sale({
      id: "paid",
      created_at: "2026-12-06T05:30:00.000Z",
      total_cents: 105,
      status: "paid",
      payment_method: "codi",
    }),
    sale({
      id: "unreconciled",
      created_at: "2026-12-06T05:30:00.000Z",
      total_cents: 1,
      status: "unreconciled",
      payment_method: "codi",
    }),
    sale({
      id: "pending",
      created_at: "2026-12-06T05:30:00.000Z",
      total_cents: 200,
      status: "pending",
      payment_method: "cash",
    }),
    sale({
      id: "credit",
      created_at: "2026-12-06T05:30:00.000Z",
      total_cents: 300,
      status: "paid",
      payment_method: "credit",
    }),
  ];

  assert.equal(bestDay(list, TZ)?.value, 105);
  const chart = byRecentDays(list, TZ, 7, new Date("2026-12-06T12:00:00.000Z"));
  assert.equal(chart.find((point) => point.key === "2026-12-05")?.value, 105);
});

test("byHour usa hora local", () => {
  const list = [sale({ id: "1", created_at: "2026-12-06T05:30:00.000Z", total_cents: 100 })];
  const points = byHour(list, TZ);
  const hour23 = points.find((point) => point.label === "23");
  assert.ok(hour23);
  assert.equal(hour23!.value, 100);
});
