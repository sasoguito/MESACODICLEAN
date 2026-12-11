import assert from "node:assert/strict";
import test from "node:test";

import type { SaleOut } from "../api/types.ts";
import { lastSaleLine, latestActiveSale, minutesAgoLabel } from "./lastSale.ts";

function sale(overrides: Partial<SaleOut> & Pick<SaleOut, "id" | "created_at" | "total_cents">): SaleOut {
  return {
    stall_id: "s1",
    day_session_id: "d1",
    folio: "F-1",
    status: "paid",
    payment_method: "cash",
    amount_received_cents: overrides.total_cents,
    change_cents: 0,
    items: [],
    ...overrides,
  };
}

test("latestActiveSale ignora anuladas y toma la más reciente", () => {
  const list = [
    sale({ id: "1", created_at: "2026-12-10T18:00:00.000Z", total_cents: 1000 }),
    sale({ id: "2", created_at: "2026-12-10T19:00:00.000Z", total_cents: 9000, status: "anulada" }),
    sale({ id: "3", created_at: "2026-12-10T18:30:00.000Z", total_cents: 5000 }),
  ];
  const latest = latestActiveSale(list);
  assert.equal(latest?.id, "3");
  assert.equal(latestActiveSale([]), null);
});

test("minutesAgoLabel y lastSaleLine", () => {
  const now = Date.parse("2026-12-10T19:00:00.000Z");
  assert.equal(minutesAgoLabel("2026-12-10T18:59:30.000Z", now), "hace un momento");
  assert.equal(minutesAgoLabel("2026-12-10T18:55:00.000Z", now), "hace 5 min");
  assert.equal(minutesAgoLabel("2026-12-10T18:00:00.000Z", now), "hace 1 h");
  const line = lastSaleLine(
    sale({ id: "1", created_at: "2026-12-10T18:55:00.000Z", total_cents: 9000 }),
    now,
  );
  assert.equal(line, "Última venta: hace 5 min · $90.00");
});
