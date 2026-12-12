/** Labels en español para estados de asistencia. */

export function attendanceStatusLabel(status: string): string {
  const value = status.trim().toLowerCase();
  if (value === "present" || value === "on_time" || value === "a_tiempo") return "A tiempo";
  if (value === "late" || value === "tardy" || value === "tarde") return "Tarde";
  if (value === "absent" || value === "falta" || value === "no") return "Falta";
  if (value === "yes" || value === "confirmed") return "Confirmado";
  if (value === "pending") return "Pendiente";
  return status;
}

export function formatAttendanceTime(
  iso: string,
  timeZone = "America/Mexico_City",
): string {
  try {
    return new Date(iso).toLocaleTimeString("es-MX", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
    });
  } catch {
    return iso.slice(11, 16);
  }
}
