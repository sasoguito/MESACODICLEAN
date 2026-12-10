import assert from "node:assert/strict";
import test from "node:test";

import { MIN_PASSWORD_LENGTH, validateNewPassword } from "./passwordRules.ts";

test("validateNewPassword rechaza corta", () => {
  const result = validateNewPassword("corto", "corto");
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /al menos 8/);
  }
});

test("validateNewPassword exige coincidencia", () => {
  const result = validateNewPassword("abcdefgh", "abcdefgH");
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error, "Las contraseñas no coinciden.");
  }
});

test("validateNewPassword acepta mínimo y coincidencia", () => {
  const password = "a".repeat(MIN_PASSWORD_LENGTH);
  const result = validateNewPassword(password, password);
  assert.deepEqual(result, { ok: true });
});
