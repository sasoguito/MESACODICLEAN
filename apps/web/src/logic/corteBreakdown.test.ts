import assert from "node:assert/strict";
import test from "node:test";

import { corteExpectedBreakdown } from "./corteBreakdown.ts";

test("corteExpectedBreakdown: fondo 505 + hoy 30 = 535", () => {
  const row = corteExpectedBreakdown(50500, 53500);
  assert.equal(row.accumulatedCents, 50500);
  assert.equal(row.todayCents, 3000);
  assert.equal(row.totalCents, 53500);
  assert.equal(row.hasAccumulation, true);
});

test("corteExpectedBreakdown: sin acumulado solo hoy", () => {
  const row = corteExpectedBreakdown(0, 3000);
  assert.equal(row.accumulatedCents, 0);
  assert.equal(row.todayCents, 3000);
  assert.equal(row.hasAccumulation, false);
});
