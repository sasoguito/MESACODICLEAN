export type InventorySegment = "entrada" | "merma" | "gasto";

export type InventoryAccessProfile = {
  user: { role: string };
  employee: {
    can_log_merchandise: boolean;
    can_log_waste_expense: boolean;
  } | null;
};

const SEGMENT_LABELS: Record<InventorySegment, string> = {
  entrada: "Entrada",
  merma: "Merma",
  gasto: "Gasto",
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

/** Opciones de UI para `<Segments>` a partir de los segmentos permitidos. */
export function segmentOptions(
  allowed: InventorySegment[],
): { id: InventorySegment; label: string }[] {
  return allowed.map((id) => ({ id, label: SEGMENT_LABELS[id] }));
}

/** Mantiene el segmento actual si sigue permitido; si no, el primero permitido. */
export function resolveInventorySegment(
  current: InventorySegment,
  allowed: InventorySegment[],
): InventorySegment {
  if (allowed.includes(current)) return current;
  return allowed[0] ?? current;
}
