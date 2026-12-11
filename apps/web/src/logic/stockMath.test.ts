import assert from "node:assert/strict";
import test from "node:test";

import { applySaleToStock } from "./stockMath.ts";

test("applySaleToStock descuenta y nunca baja de 0", () => {
  const stock = { a: 5, b: 2 };
  assert.deepEqual(applySaleToStock(stock, [{ product_id: "a", quantity: 3 }]), { a: 2, b: 2 });
  assert.deepEqual(applySaleToStock(stock, [{ product_id: "b", quantity: 9 }]), { a: 5, b: 0 });
  assert.deepEqual(
    applySaleToStock(stock, [
      { product_id: "a", quantity: 2 },
      { product_id: "b", quantity: 1 },
    ]),
    { a: 3, b: 1 },
  );
});

test("applySaleToStock no altera productos desconocidos", () => {
  const stock = { a: 4 };
  assert.deepEqual(applySaleToStock(stock, [{ product_id: "ghost", quantity: 2 }]), { a: 4 });
  assert.deepEqual(
    applySaleToStock(stock, [
      { product_id: "ghost", quantity: 99 },
      { product_id: "a", quantity: 1 },
    ]),
    { a: 3 },
  );
});

test("applySaleToStock no muta el mapa original", () => {
  const stock = { a: 3 };
  const next = applySaleToStock(stock, [{ product_id: "a", quantity: 1 }]);
  assert.deepEqual(stock, { a: 3 });
  assert.deepEqual(next, { a: 2 });
});

test("applySaleToStock ignora cantidades no positivas o no finitas", () => {
  const stock = { a: 3 };
  assert.deepEqual(applySaleToStock(stock, [{ product_id: "a", quantity: 0 }]), { a: 3 });
  assert.deepEqual(applySaleToStock(stock, [{ product_id: "a", quantity: -2 }]), { a: 3 });
  assert.deepEqual(applySaleToStock(stock, [{ product_id: "a", quantity: Number.NaN }]), { a: 3 });
});
