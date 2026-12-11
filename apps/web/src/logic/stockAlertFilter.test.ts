import assert from "node:assert/strict";
import test from "node:test";

import { filterResolvedStockAlerts } from "./stockAlertFilter.ts";

const products = [
  { id: "p1", name: "Papas" },
  { id: "p2", name: "Chicharrones" },
];

test("filterResolvedStockAlerts oculta Se acabaron si ya hay stock", () => {
  const notes = [
    {
      trigger: "product_sold_out",
      title: "Se acabaron Papas",
      body: "Se acabaron Papas en Puesto 1.",
    },
  ];
  assert.equal(
    filterResolvedStockAlerts(notes, {
      products,
      stockLevels: [{ product_id: "p1", quantity: 4 }],
    }).length,
    0,
  );
  assert.equal(
    filterResolvedStockAlerts(notes, {
      products,
      stockLevels: [{ product_id: "p1", quantity: 0 }],
    }).length,
    1,
  );
});

test("filterResolvedStockAlerts oculta Quedan N si stock supera umbral", () => {
  const notes = [
    {
      trigger: "stock_low",
      title: "Quedan 2 de Chicharrones",
      body: "Quedan 2 piezas de Chicharrones en Puesto 1.",
    },
  ];
  assert.equal(
    filterResolvedStockAlerts(notes, {
      products,
      stockLevels: [{ product_id: "p2", quantity: 8 }],
    }).length,
    0,
  );
  assert.equal(
    filterResolvedStockAlerts(notes, {
      products,
      stockLevels: [{ product_id: "p2", quantity: 3 }],
    }).length,
    1,
  );
});

test("filterResolvedStockAlerts conserva avisos no de stock", () => {
  const notes = [{ trigger: "pey_ready", title: "Pey listo", body: "CoDi activo." }];
  assert.equal(
    filterResolvedStockAlerts(notes, { products, stockLevels: [] }).length,
    1,
  );
});
