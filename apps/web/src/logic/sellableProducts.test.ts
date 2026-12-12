import assert from "node:assert/strict";
import test from "node:test";

import {
  isSellableCatalogProduct,
  sellableCatalogProducts,
} from "./sellableProducts.ts";

test("isSellableCatalogProduct keeps $0.01 demo SKUs; hides archived and named junk", () => {
  assert.equal(
    isSellableCatalogProduct({ name: "Papas", price_cents: 4500, is_available: true }),
    true,
  );
  assert.equal(
    isSellableCatalogProduct({ name: "Algo", price_cents: 1, is_available: true }),
    true,
  );
  assert.equal(
    isSellableCatalogProduct({ name: "Prueba Auditoría", price_cents: 1, is_available: true }),
    false,
  );
  assert.equal(
    isSellableCatalogProduct({ name: "prueba codi", price_cents: 100, is_available: true }),
    false,
  );
  assert.equal(
    isSellableCatalogProduct({
      name: "Papas",
      price_cents: 4500,
      is_available: true,
      archived_at: "2026-01-01T00:00:00Z",
    }),
    false,
  );
});

test("sellableCatalogProducts hides unavailable products even when stock remains", () => {
  const catalog = [
    { id: "visible", name: "Papas", price_cents: 4500, is_available: true },
    { id: "hidden", name: "Papas fritas $0.01", price_cents: 1, is_available: false, stock: 41 },
  ];

  assert.deepEqual(sellableCatalogProducts(catalog).map((product) => product.id), ["visible"]);
});
