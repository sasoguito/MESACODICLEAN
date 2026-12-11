import assert from "node:assert/strict";
import test from "node:test";

import { formatStockLabel, pluralize } from "./text.ts";

test("pluralize: 1 es singular; 0 y 2+ son plural", () => {
  assert.equal(pluralize(1, "venta", "ventas"), "venta");
  assert.equal(pluralize(0, "venta", "ventas"), "ventas");
  assert.equal(pluralize(2, "producto", "productos"), "productos");
});

test("formatStockLabel: un puesto solo N; varios N en total", () => {
  assert.equal(formatStockLabel(12, 1), "12");
  assert.equal(formatStockLabel(12, 0), "12");
  assert.equal(formatStockLabel(12, 3), "12 en total");
});
