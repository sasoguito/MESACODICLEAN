export type InventorySegment = "entrada" | "merma" | "gasto";

export type InventoryAccessProfile = {
  user: { role: string };
  employee: {
    can_log_merchandise: boolean;
    can_log_waste_expense: boolean;
  } | null;
};

/** Segmentos de Inventario que el perfil puede usar (dueño: los tres). */
export function allowedSegments(profile: InventoryAccessProfile | null | undefined): InventorySegment[] {
  if (!profile) return [];
  if (profile.user.role === "owner") return ["entrada", "merma", "gasto"];

  const employee = profile.employee;
  if (!employee) return [];

  const segments: InventorySegment[] = [];
  if (employee.can_log_merchandise) segments.push("entrada");
  if (employee.can_log_waste_expense) {
    segments.push("merma", "gasto");
  }
  return segments;
}
