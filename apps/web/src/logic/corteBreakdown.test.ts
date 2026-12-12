import assert from "node:assert/strict";
import test from "node:test";

import { corteExpectedBreakdown } from "./corteBreakdown.ts";

test("corteExpectedBreakdown: fondo 0 + hoy 30 + acumulado 505 = 535", () => {
  const row = corteExpectedBreakdown(0, 3000, 50500, 53500);
  assert.equal(row.fondoCents, 0);
  assert.equal(row.todayCents, 3000);
  assert.equal(row.priorCents, 50500);
  assert.equal(row.totalCents, 53500);
  assert.equal(row.hasPrior, true);
  assert.equal(row.hasFondo, false);
});

test("corteExpectedBreakdown: con fondo y sin días previos", () => {
  const row = corteExpectedBreakdown(10000, 6000, 0, 16000);
  assert.equal(row.fondoCents, 10000);
  assert.equal(row.todayCents, 6000);
  assert.equal(row.priorCents, 0);
  assert.equal(row.hasPrior, false);
  assert.equal(row.hasFondo, true);
});

test("corteExpectedBreakdown: solo hoy", () => {
  const row = corteExpectedBreakdown(0, 3000, 0, 3000);
  assert.equal(row.fondoCents, 0);
  assert.equal(row.todayCents, 3000);
  assert.equal(row.priorCents, 0);
  assert.equal(row.hasPrior, false);
});
