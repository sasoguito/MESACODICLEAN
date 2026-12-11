import assert from "node:assert/strict";
import test from "node:test";

import { applyQuickIncrement } from "./quickIncrement.ts";

test("applyQuickIncrement suma sin tope cuando hay stock", () => {
  assert.deepEqual(applyQuickIncrement(1, 5, 20), { nextQty: 6, capped: false });
  assert.deepEqual(applyQuickIncrement(2, 10, 50), { nextQty: 12, capped: false });
});

test("applyQuickIncrement marca capped al topar stock con +5/+10", () => {
  assert.deepEqual(applyQuickIncrement(1, 5, 3), { nextQty: 3, capped: true });
  assert.deepEqual(applyQuickIncrement(5, 10, 9), { nextQty: 9, capped: true });
  assert.deepEqual(applyQuickIncrement(9, 1, 9), { nextQty: 9, capped: true });
});

test("applyQuickIncrement no capea si stock es null o stale", () => {
  assert.deepEqual(applyQuickIncrement(1, 5, null), { nextQty: 6, capped: false });
  assert.deepEqual(applyQuickIncrement(1, 5, 2, true), { nextQty: 6, capped: false });
});

test("applyQuickIncrement no marca capped en decrementos", () => {
  assert.deepEqual(applyQuickIncrement(5, -1, 3), { nextQty: 4, capped: false });
  assert.deepEqual(applyQuickIncrement(1, -1, 0), { nextQty: 0, capped: false });
});
