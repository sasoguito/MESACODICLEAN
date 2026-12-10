import assert from "node:assert/strict";
import test from "node:test";

import type { DaySessionOut, EmployeeOut, StallOut } from "../api/types.ts";
import { canDeactivateStall } from "./stallRules.ts";

const stallA: StallOut = {
  id: "a",
  business_id: "b",
  name: "Centro",
  address: null,
  is_active: true,
};
const stallB: StallOut = {
  id: "b",
  business_id: "b",
  name: "Norte",
  address: null,
  is_active: true,
};

function employee(partial: Partial<EmployeeOut> & Pick<EmployeeOut, "id" | "nickname">): EmployeeOut {
  return {
    business_id: "b",
    full_name: partial.nickname,
    phone: "5512345678",
    photo_url: null,
    default_stall_id: null,
    can_sell: true,
    can_log_waste_expense: false,
    can_log_merchandise: false,
    is_trusted: false,
    code: "MESA-TEST-AB12",
    status: "active",
    ...partial,
  };
}

test("bloquea el último puesto activo", () => {
  const result = canDeactivateStall({
    stall: stallA,
    stalls: [stallA],
    openSessions: [],
    employees: [],
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /último puesto/i);
});

test("bloquea si hay día abierto", () => {
  const open: DaySessionOut = {
    id: "s1",
    stall_id: "a",
    status: "open",
    opening_cash_cents: 0,
    closed_at: null,
  };
  const result = canDeactivateStall({
    stall: stallA,
    stalls: [stallA, stallB],
    openSessions: [open],
    employees: [],
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /día abierto/i);
});

test("advierte empleados asignados pero permite", () => {
  const result = canDeactivateStall({
    stall: stallA,
    stalls: [stallA, stallB],
    openSessions: [],
    employees: [employee({ id: "e1", nickname: "Lupe", default_stall_id: "a" })],
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0]!, /Lupe/);
  }
});

test("caso feliz sin advertencias", () => {
  const result = canDeactivateStall({
    stall: stallA,
    stalls: [stallA, stallB],
    openSessions: [],
    employees: [employee({ id: "e1", nickname: "Lupe", default_stall_id: "b" })],
  });
  assert.deepEqual(result, { ok: true, warnings: [] });
});
