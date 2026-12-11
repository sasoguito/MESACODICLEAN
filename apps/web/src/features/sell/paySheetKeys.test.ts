import assert from "node:assert/strict";
import test from "node:test";

import { paySheetKeyAction, shouldIgnorePaySheetKey } from "./paySheetKeys.ts";

test("Escape al elegir método vuelve al carrito", () => {
  assert.equal(paySheetKeyAction("Escape", "choosing_method"), "back_to_cart");
});

test("Escape al capturar efectivo vuelve al carrito", () => {
  assert.equal(paySheetKeyAction("Escape", "capturing_cash"), "back_to_cart");
});

test("Escape con CoDi pendiente pide confirmación (no cancela en silencio)", () => {
  assert.equal(paySheetKeyAction("Escape", "codi_pending"), "confirm_cancel");
});

test("otras teclas no hacen nada", () => {
  assert.equal(paySheetKeyAction("Enter", "choosing_method"), null);
  assert.equal(paySheetKeyAction("Enter", "codi_pending"), null);
  assert.equal(paySheetKeyAction("a", "capturing_cash"), null);
});

test("ignora Escape durante composición IME", () => {
  assert.equal(shouldIgnorePaySheetKey({ isComposing: true }), true);
  assert.equal(shouldIgnorePaySheetKey({ isComposing: false }), false);
  assert.equal(shouldIgnorePaySheetKey({}), false);
});
