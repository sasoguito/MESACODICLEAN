import assert from "node:assert/strict";
import test from "node:test";

import type { EmployeeOut } from "../api/types.ts";
import {
  allowedSegments,
  resolveInventorySegment,
  segmentOptions,
  type InventoryAccessProfile,
} from "./inventoryAccess.ts";

function employee(partial: Partial<EmployeeOut> = {}): EmployeeOut {
  return {
    id: "e1",
    business_id: "b",
    full_name: "Lupe",
    nickname: "Lupe",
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

function profile(partial: {
  role?: string;
  employee?: EmployeeOut | null;
}): InventoryAccessProfile {
  return {
    user: { role: partial.role ?? "employee" },
    employee: partial.employee === undefined ? employee() : partial.employee,
  };
}

test("dueño tiene Entrada, Merma y Gasto", () => {
  assert.deepEqual(allowedSegments(profile({ role: "owner", employee: null })), [
    "entrada",
    "merma",
    "gasto",
  ]);
});

test("empleado con mercancía solo Entrada", () => {
  assert.deepEqual(
    allowedSegments(profile({ employee: employee({ can_log_merchandise: true }) })),
    ["entrada"],
  );
});

test("empleado con merma/gasto tiene Merma y Gasto", () => {
  assert.deepEqual(
    allowedSegments(profile({ employee: employee({ can_log_waste_expense: true }) })),
    ["merma", "gasto"],
  );
});

test("empleado con ambos permisos tiene los tres", () => {
  assert.deepEqual(
    allowedSegments(
      profile({
        employee: employee({ can_log_merchandise: true, can_log_waste_expense: true }),
      }),
    ),
    ["entrada", "merma", "gasto"],
  );
});

test("empleado sin permisos no tiene segmentos", () => {
  assert.deepEqual(allowedSegments(profile({})), []);
});

test("sin perfil o sin empleado no tiene segmentos", () => {
  assert.deepEqual(allowedSegments(null), []);
  assert.deepEqual(allowedSegments(undefined), []);
  assert.deepEqual(allowedSegments(profile({ employee: null })), []);
});

test("segmentOptions: dueño ve las tres etiquetas", () => {
  assert.deepEqual(segmentOptions(["entrada", "merma", "gasto"]), [
    { id: "entrada", label: "Entrada" },
    { id: "merma", label: "Merma" },
    { id: "gasto", label: "Gasto" },
  ]);
});

test("segmentOptions: empleado con todos los permisos", () => {
  const allowed = allowedSegments(
    profile({
      employee: employee({ can_log_merchandise: true, can_log_waste_expense: true }),
    }),
  );
  assert.deepEqual(segmentOptions(allowed), [
    { id: "entrada", label: "Entrada" },
    { id: "merma", label: "Merma" },
    { id: "gasto", label: "Gasto" },
  ]);
});

test("segmentOptions: solo merma / solo entradas / ninguno", () => {
  assert.deepEqual(segmentOptions(["merma"]), [{ id: "merma", label: "Merma" }]);
  assert.deepEqual(segmentOptions(["entrada"]), [{ id: "entrada", label: "Entrada" }]);
  assert.deepEqual(segmentOptions([]), []);
});

test("resolveInventorySegment conserva el actual si sigue permitido", () => {
  assert.equal(resolveInventorySegment("merma", ["entrada", "merma", "gasto"]), "merma");
});

test("resolveInventorySegment reasigna al primero si el actual no está permitido", () => {
  assert.equal(resolveInventorySegment("gasto", ["entrada"]), "entrada");
  assert.equal(resolveInventorySegment("entrada", []), "entrada");
});
