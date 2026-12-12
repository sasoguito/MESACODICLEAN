import assert from "node:assert/strict";
import test from "node:test";

import {
  isHiddenOwnerProduct,
  isSellableCatalogProduct,
  ownerCatalogProducts,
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

test("owner catalog hides archived and unavailable products by default", () => {
  const catalog = [
    { id: "active", is_available: true, archived_at: null },
    { id: "unavailable", is_available: false, archived_at: null },
    { id: "archived", is_available: true, archived_at: "2026-01-01T00:00:00Z" },
  ];

  assert.deepEqual(ownerCatalogProducts(catalog).map((product) => product.id), ["active"]);
  assert.deepEqual(
    ownerCatalogProducts(catalog, true).map((product) => product.id),
    ["active", "unavailable", "archived"],
  );
  assert.equal(isHiddenOwnerProduct(catalog[1]!), true);
});

test("Inventario de Empleada excluye productos ocultos y archivados", () => {
  const catalog = [
    { id: "visible", name: "Papas", price_cents: 4500, is_available: true, archived_at: null },
    { id: "hidden", name: "Papas fritas", price_cents: 1, is_available: false, archived_at: null },
    {
      id: "archived",
      name: "Producto archivado",
      price_cents: 100,
      is_available: true,
      archived_at: "2026-01-01T00:00:00Z",
    },
    { id: "visible-cheap", name: "Demo", price_cents: 1, is_available: true, archived_at: null },
  ];

  assert.deepEqual(
    ownerCatalogProducts(catalog).map((product) => product.id),
    ["visible", "visible-cheap"],
  );
});
