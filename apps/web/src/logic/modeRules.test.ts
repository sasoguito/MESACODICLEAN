import assert from "node:assert/strict";
import test from "node:test";

import type { EmployeeOut } from "../api/types.ts";
import { canChangeMode } from "./modeRules.ts";

function employee(partial: Partial<EmployeeOut> & Pick<EmployeeOut, "id" | "status">): EmployeeOut {
  return {
    business_id: "b",
    full_name: "Test",
    nickname: "Test",
    phone: "5512345678",
    photo_url: null,
    default_stall_id: null,
    can_sell: true,
    can_log_waste_expense: false,
    can_log_merchandise: false,
    is_trusted: false,
    code: "MESA-TEST-AB12",
    ...partial,
  };
}

test("mismo modo no pide nada", () => {
  const result = canChangeMode({
    current: "solo",
    next: "solo",
    employees: [],
    hasOwnOpenSession: false,
  });
  assert.deepEqual(result, { ok: true, needsConfirm: false });
});

test("a Solo con empleados activos bloquea", () => {
  const result = canChangeMode({
    current: "colaborativo",
    next: "solo",
    employees: [
      employee({ id: "1", status: "active" }),
      employee({ id: "2", status: "activo" }),
      employee({ id: "3", status: "inactive" }),
    ],
    hasOwnOpenSession: false,
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.activeEmployeeCount, 2);
    assert.equal(result.goToEmployees, true);
    assert.match(result.reason, /2 empleados/);
  }
});

test("a Solo sin activos permite", () => {
  const result = canChangeMode({
    current: "colaborativo",
    next: "solo",
    employees: [employee({ id: "1", status: "inactive" })],
    hasOwnOpenSession: true,
  });
  assert.deepEqual(result, { ok: true, needsConfirm: false });
});

test("a Colaborativo pide confirmación", () => {
  const result = canChangeMode({
    current: "solo",
    next: "colaborativo",
    employees: [],
    hasOwnOpenSession: false,
  });
  assert.equal(result.ok, true);
  if (result.ok && result.needsConfirm) {
    assert.match(result.message, /supervisa/);
    assert.deepEqual(result.warnings, []);
  }
});

test("a Colaborativo advierte día abierto", () => {
  const result = canChangeMode({
    current: "solo",
    next: "colaborativo",
    employees: [],
    hasOwnOpenSession: true,
  });
  assert.equal(result.ok, true);
  if (result.ok && result.needsConfirm) {
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0]!, /día abierto/);
  }
});
