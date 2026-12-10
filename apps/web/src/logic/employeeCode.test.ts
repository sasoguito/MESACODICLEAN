import assert from "node:assert/strict";
import test from "node:test";

import { formatEmployeeCodeInput, isEmployeeCodeShape } from "./employeeCode.ts";

test("formatEmployeeCodeInput mayúsculas y limpia", () => {
  assert.equal(formatEmployeeCodeInput("mesa-juan-ab12"), "MESA-JUAN-AB12");
  assert.equal(formatEmployeeCodeInput("mesa--juan--ab12!"), "MESA-JUAN-AB12");
  assert.equal(formatEmployeeCodeInput("  mesa-lu  "), "MESA-LU");
});

test("isEmployeeCodeShape", () => {
  assert.equal(isEmployeeCodeShape("MESA-JUAN-AB12"), true);
  assert.equal(isEmployeeCodeShape("mesa-juan-ab12"), true);
  assert.equal(isEmployeeCodeShape("JUAN-AB12"), false);
  assert.equal(isEmployeeCodeShape("MESA-JUAN-ABC"), false);
  assert.equal(isEmployeeCodeShape("MESA-J-AB12"), false);
});
