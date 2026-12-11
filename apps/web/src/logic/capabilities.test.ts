import assert from "node:assert/strict";
import test from "node:test";

import { PRODUCT_ARCHIVE_SUPPORTED, productRemoved } from "./capabilities.ts";

test("PRODUCT_ARCHIVE_SUPPORTED is true after backend 16962ae (B9)", () => {
  assert.equal(PRODUCT_ARCHIVE_SUPPORTED, true);
});

test("productRemoved es true si el id ya no está en la lista", () => {
  assert.equal(productRemoved([{ id: "a" }, { id: "b" }], "c"), true);
  assert.equal(productRemoved([], "x"), true);
});

test("productRemoved es false si el id sigue en la lista", () => {
  assert.equal(productRemoved([{ id: "a" }, { id: "b" }], "a"), false);
  assert.equal(productRemoved([{ id: "x" }], "x"), false);
});
