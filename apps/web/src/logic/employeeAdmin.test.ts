import assert from "node:assert/strict";
import test from "node:test";

import {
  canSwitchToSoloMode,
  countActiveEmployees,
  deactivateConfirmMessage,
  permissionsFromEmployee,
  permissionsPatch,
} from "./employeeAdmin.ts";

const base = {
  can_sell: true,
  can_log_merchandise: false,
  can_log_waste_expense: true,
  is_trusted: false,
};

test("countActiveEmployees cuenta active/activo e ignora inactive", () => {
  assert.equal(
    countActiveEmployees([
      { status: "active" },
      { status: "Activo" },
      { status: "inactive" },
      { status: "INACTIVE" },
    ]),
    2,
  );
});

test("canSwitchToSoloMode solo con cero activos", () => {
  assert.equal(canSwitchToSoloMode([{ status: "inactive" }]), true);
  assert.equal(canSwitchToSoloMode([]), true);
  assert.equal(canSwitchToSoloMode([{ status: "active" }]), false);
});

test("permissionsPatch omite campos iguales", () => {
  const current = permissionsFromEmployee(base);
  assert.equal(permissionsPatch(current, { ...current }), null);
  assert.deepEqual(permissionsPatch(current, { ...current, can_sell: false }), {
    can_sell: false,
  });
  assert.deepEqual(
    permissionsPatch(current, {
      can_sell: false,
      can_log_merchandise: true,
      can_log_waste_expense: false,
      is_trusted: true,
    }),
    {
      can_sell: false,
      can_log_merchandise: true,
      can_log_waste_expense: false,
      is_trusted: true,
    },
  );
});

test("deactivateConfirmMessage usa el nombre y conserva el aviso de ventas", () => {
  const message = deactivateConfirmMessage("MESA-TEMP-7110");
  assert.match(message, /MESA-TEMP-7110/);
  assert.match(message, /ventas históricas se conservan/);
});
