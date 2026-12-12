import assert from "node:assert/strict";
import test from "node:test";

import { isSellableCatalogProduct } from "./sellableProducts.ts";

test("isSellableCatalogProduct hides junk and penny SKUs", () => {
  assert.equal(
    isSellableCatalogProduct({ name: "Papas", price_cents: 4500 }),
    true,
  );
  assert.equal(
    isSellableCatalogProduct({ name: "Prueba Auditoría", price_cents: 1 }),
    false,
  );
  assert.equal(
    isSellableCatalogProduct({ name: "Algo", price_cents: 1 }),
    false,
  );
  assert.equal(
    isSellableCatalogProduct({
      name: "Papas",
      price_cents: 4500,
      archived_at: "2026-01-01T00:00:00Z",
    }),
    false,
  );
});
