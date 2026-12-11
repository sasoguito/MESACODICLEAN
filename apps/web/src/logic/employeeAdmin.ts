import type { EmployeeOut } from "../api/types.ts";

export type EmployeePermissionPatch = {
  can_sell: boolean;
  can_log_merchandise: boolean;
  can_log_waste_expense: boolean;
  is_trusted: boolean;
};

export type EmployeePermissionsDraft = EmployeePermissionPatch;

function isActiveStatus(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return normalized === "active" || normalized === "activo";
}

/** Cuenta empleados activos (mismo criterio que modeRules). */
export function countActiveEmployees(
  employees: Pick<EmployeeOut, "status">[],
): number {
  return employees.filter((employee) => isActiveStatus(employee.status)).length;
}

/** True si ya no quedan activos (permite Colaborativo → Solo). */
export function canSwitchToSoloMode(
  employees: Pick<EmployeeOut, "status">[],
): boolean {
  return countActiveEmployees(employees) === 0;
}

export function permissionsFromEmployee(
  employee: Pick<
    EmployeeOut,
    "can_sell" | "can_log_merchandise" | "can_log_waste_expense" | "is_trusted"
  >,
): EmployeePermissionsDraft {
  return {
    can_sell: employee.can_sell,
    can_log_merchandise: employee.can_log_merchandise,
    can_log_waste_expense: employee.can_log_waste_expense,
    is_trusted: employee.is_trusted,
  };
}

/** Diff de permisos para PATCH; null si no hay cambios. */
export function permissionsPatch(
  current: EmployeePermissionsDraft,
  next: EmployeePermissionsDraft,
): Partial<EmployeePermissionPatch> | null {
  const patch: Partial<EmployeePermissionPatch> = {};
  if (current.can_sell !== next.can_sell) patch.can_sell = next.can_sell;
  if (current.can_log_merchandise !== next.can_log_merchandise) {
    patch.can_log_merchandise = next.can_log_merchandise;
  }
  if (current.can_log_waste_expense !== next.can_log_waste_expense) {
    patch.can_log_waste_expense = next.can_log_waste_expense;
  }
  if (current.is_trusted !== next.is_trusted) patch.is_trusted = next.is_trusted;
  return Object.keys(patch).length > 0 ? patch : null;
}

export function deactivateConfirmMessage(displayName: string): string {
  const name = displayName.trim() || "este empleado";
  return `¿Dar de baja a ${name}? Perderá acceso inmediato con su código, pero sus ventas históricas se conservan.`;
}
