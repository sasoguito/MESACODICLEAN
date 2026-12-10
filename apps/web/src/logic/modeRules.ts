import type { EmployeeOut } from "../api/types.ts";

export type BusinessMode = "solo" | "colaborativo";

export type ModeChangeInput = {
  current: BusinessMode | string;
  next: BusinessMode | string;
  employees: EmployeeOut[];
  hasOwnOpenSession: boolean;
};

export type ModeChangeResult =
  | { ok: true; needsConfirm: false }
  | {
      ok: true;
      needsConfirm: true;
      title: string;
      message: string;
      warnings: string[];
    }
  | {
      ok: false;
      reason: string;
      activeEmployeeCount?: number;
      goToEmployees?: boolean;
    };

function isActiveEmployee(employee: EmployeeOut): boolean {
  const status = employee.status.trim().toLowerCase();
  return status === "active" || status === "activo";
}

/**
 * Reglas de UI para cambiar Solo ↔ Colaborativo.
 * TODO(backend): validar también en el servidor al hacer PATCH de mode.
 */
export function canChangeMode(input: ModeChangeInput): ModeChangeResult {
  if (input.current === input.next) {
    return { ok: true, needsConfirm: false };
  }

  if (input.next === "solo") {
    const active = input.employees.filter(isActiveEmployee);
    if (active.length > 0) {
      return {
        ok: false,
        reason:
          active.length === 1
            ? "Hay 1 empleado activo. Dalos de baja antes de pasar a Solo."
            : `Hay ${active.length} empleados activos. Dalos de baja antes de pasar a Solo.`,
        activeEmployeeCount: active.length,
        goToEmployees: true,
      };
    }
    return { ok: true, needsConfirm: false };
  }

  if (input.next === "colaborativo") {
    const warnings: string[] = [];
    if (input.hasOwnOpenSession) {
      warnings.push("Tienes un día abierto; al pasar a Colaborativo dejas de vender.");
    }
    return {
      ok: true,
      needsConfirm: true,
      title: "Pasar a Colaborativo",
      message: "En Colaborativo el dueño supervisa y ya no vende. Los empleados atienden la caja.",
      warnings,
    };
  }

  return { ok: true, needsConfirm: false };
}
