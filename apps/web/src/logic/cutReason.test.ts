import assert from "node:assert/strict";
import test from "node:test";

import { cutReasonRequired, validateCutReason } from "./cutReason.ts";

test("cutReasonRequired solo con diferencia", () => {
  assert.equal(cutReasonRequired(null, 1000), false);
  assert.equal(cutReasonRequired(1000, 1000), false);
  assert.equal(cutReasonRequired(900, 1000), true);
  assert.equal(cutReasonRequired(1100, 1000), true);
});

test("validateCutReason exige texto si hay diferencia", () => {
  assert.equal(validateCutReason(1000, 1000, "").ok, true);
  assert.equal(validateCutReason(900, 1000, " ").ok, false);
  assert.equal(validateCutReason(900, 1000, "Faltó cambio").ok, true);
});
