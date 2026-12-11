import assert from "node:assert/strict";
import test from "node:test";

import { clampSalesLimit, SALES_LIMIT_MAX } from "./salesLimits.ts";

test("clampSalesLimit respeta el tope del contrato (200)", () => {
  assert.equal(clampSalesLimit(500), SALES_LIMIT_MAX);
  assert.equal(clampSalesLimit(200), 200);
  assert.equal(clampSalesLimit(50), 50);
  assert.equal(clampSalesLimit(0), 1);
  assert.equal(clampSalesLimit(-3), 1);
  assert.equal(clampSalesLimit(199.9), 199);
});
