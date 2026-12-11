import { dayBoundsIso, mxYmd } from "./salesPeriod.ts";

const MX = "America/Mexico_City";

/** "jue 10 dic" desde un YMD `YYYY-MM-DD`. */
export function formatDayLabel(ymd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return ymd;
  const date = new Date(`${ymd}T12:00:00.000-06:00`);
  const raw = new Intl.DateTimeFormat("es-MX", {
    timeZone: MX,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
  // Normaliza "jue., 10 de dic." → "jue 10 dic"
  return raw
    .replace(/\./g, "")
    .replace(/\s+de\s+/g, " ")
    .replace(/,/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** ¿Los límites del reporte coinciden con el día México de `ymd`? */
export function reportBoundsMatchMx(
  report: { start?: string | null; end?: string | null } | null | undefined,
  ymd: string = mxYmd(),
): boolean {
  if (!report?.start || !report?.end) return false;
  const expected = dayBoundsIso(ymd);
  const startMs = Date.parse(report.start);
  const endMs = Date.parse(report.end);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false;
  const expectedStart = Date.parse(expected.fromIso);
  const expectedEnd = Date.parse(expected.toIso);
  // Tolerancia 1 s por redondeos del servidor.
  return Math.abs(startMs - expectedStart) <= 1000 && Math.abs(endMs - expectedEnd) <= 1000;
}
