import type { DaySessionOut, EmployeeOut, StallOut } from "../api/types.ts";
import { isDayOpen } from "./money.ts";

export type StallDeactivateInput = {
  stall: StallOut;
  stalls: StallOut[];
  openSessions: DaySessionOut[];
  employees: EmployeeOut[];
};

export type StallDeactivateResult =
  | { ok: true; warnings: string[] }
  | { ok: false; reason: string };

function employeeIsActive(employee: EmployeeOut): boolean {
  const status = employee.status.trim().toLowerCase();
  return status === "active" || status === "activo";
}

/**
 * Reglas locales antes de desactivar un puesto.
 * El servidor también debe validar; esto evita errores obvios en la UI.
 */
export function canDeactivateStall(input: StallDeactivateInput): StallDeactivateResult {
  const activeCount = input.stalls.filter((item) => item.is_active).length;
  if (input.stall.is_active && activeCount <= 1) {
    return { ok: false, reason: "No puedes desactivar el último puesto activo." };
  }

  const openHere = input.openSessions.some(
    (session) => session.stall_id === input.stall.id && isDayOpen(session),
  );
  if (openHere) {
    return { ok: false, reason: "Cierra el día abierto de este puesto antes de desactivarlo." };
  }

  const assigned = input.employees.filter(
    (employee) => employeeIsActive(employee) && employee.default_stall_id === input.stall.id,
  );
  const warnings: string[] = [];
  if (assigned.length === 1) {
    warnings.push(
      `${assigned[0]!.nickname || assigned[0]!.full_name} tiene este puesto asignado.`,
    );
  } else if (assigned.length > 1) {
    warnings.push(`${assigned.length} empleados tienen este puesto asignado.`);
  }

  return { ok: true, warnings };
}
