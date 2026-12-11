import assert from "node:assert/strict";
import test from "node:test";

import { capQuantity, isStockStale, stockMapFromLevels } from "./stockCap.ts";

test("capQuantity respeta stock fresco y no bloquea si stale", () => {
  assert.equal(capQuantity(5, 2, false), 2);
  assert.equal(capQuantity(5, 2, true), 5);
  assert.equal(capQuantity(5, null, false), 5);
  assert.equal(capQuantity(0, 3, false), 0);
  assert.equal(capQuantity(3, 0, false), 0);
});

test("isStockStale a los 2 minutos", () => {
  const now = 1_000_000;
  assert.equal(isStockStale(now - 60_000, now), false);
  assert.equal(isStockStale(now - 121_000, now), true);
  assert.equal(isStockStale(null, now), true);
});

test("stockMapFromLevels suma por producto", () => {
  assert.deepEqual(
    stockMapFromLevels([
      { product_id: "a", quantity: 2 },
      { product_id: "a", quantity: 1 },
      { product_id: "b", quantity: 4 },
    ]),
    { a: 3, b: 4 },
  );
});
