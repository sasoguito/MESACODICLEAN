import type { CashCutOut } from "../api/types.ts";

export type WeekCutsGroup = {
  weekStartYmd: string;
  weekEndYmd: string;
  label: string;
  cuts: CashCutOut[];
  sumDifferenceCents: number;
  balancedCount: number;
  shortCount: number;
  overCount: number;
  /** Días (YMD) con ventas en la semana pero sin corte. */
  daysWithoutCut: string[];
};

function ymdInTz(isoOrDate: string | Date, timezone: string): string {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function weekdayInTz(iso: string, timezone: string): number {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
  }).format(new Date(iso));
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[name] ?? 0;
}

/** Lunes (YMD) de la semana que contiene `ymd` (semana lun–dom). */
export function mondayOfWeek(ymd: string, timezone: string): string {
  // Usamos mediodía UTC del YMD como ancla; weekday lo calculamos en timezone.
  const anchorIso = `${ymd}T18:00:00.000Z`;
  const weekday = weekdayInTz(anchorIso, timezone);
  // weekday: 0=dom … 6=sáb; días desde lunes:
  const daysFromMonday = weekday === 0 ? 6 : weekday - 1;
  const base = new Date(`${ymd}T12:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() - daysFromMonday);
  return ymdInTz(base, timezone);
}

export function addDaysYmdUtc(ymd: string, days: number, timezone: string): string {
  const base = new Date(`${ymd}T12:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return ymdInTz(base, timezone);
}

export function formatWeekLabel(weekStartYmd: string, weekEndYmd: string): string {
  const fmt = (ymd: string) => {
    const [, m, d] = ymd.split("-");
    return `${Number(d)}/${Number(m)}`;
  };
  return `${fmt(weekStartYmd)} – ${fmt(weekEndYmd)}`;
}

/**
 * Agrupa cortes por semana (lunes–domingo) en la zona del negocio.
 * `saleYmds` son días con ventas (YMD locales) para detectar días sin corte.
 */
export function groupCutsByWeek(
  cuts: CashCutOut[],
  timezone: string,
  saleYmds: string[] = [],
): WeekCutsGroup[] {
  const byWeek = new Map<string, CashCutOut[]>();
  for (const cut of cuts) {
    const ymd = ymdInTz(cut.created_at, timezone);
    const monday = mondayOfWeek(ymd, timezone);
    const list = byWeek.get(monday) ?? [];
    list.push(cut);
    byWeek.set(monday, list);
  }

  const saleSet = new Set(saleYmds);
  const allMondays = new Set(byWeek.keys());
  for (const saleDay of saleSet) allMondays.add(mondayOfWeek(saleDay, timezone));
  const mondays = Array.from(allMondays).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

  return mondays.map((weekStartYmd) => {
    const weekEndYmd = addDaysYmdUtc(weekStartYmd, 6, timezone);
    const weekCuts = (byWeek.get(weekStartYmd) ?? []).slice().sort((a, b) =>
      a.created_at < b.created_at ? 1 : -1,
    );
    let sumDifferenceCents = 0;
    let balancedCount = 0;
    let shortCount = 0;
    let overCount = 0;
    const cutDays = new Set<string>();
    for (const cut of weekCuts) {
      sumDifferenceCents += cut.difference_cents;
      if (cut.difference_cents === 0) balancedCount += 1;
      else if (cut.difference_cents < 0) shortCount += 1;
      else overCount += 1;
      cutDays.add(ymdInTz(cut.created_at, timezone));
    }

    const daysWithoutCut: string[] = [];
    for (let i = 0; i < 7; i += 1) {
      const day = addDaysYmdUtc(weekStartYmd, i, timezone);
      if (saleSet.has(day) && !cutDays.has(day)) daysWithoutCut.push(day);
    }

    return {
      weekStartYmd,
      weekEndYmd,
      label: formatWeekLabel(weekStartYmd, weekEndYmd),
      cuts: weekCuts,
      sumDifferenceCents,
      balancedCount,
      shortCount,
      overCount,
      daysWithoutCut,
    };
  });
}

export function differencePill(differenceCents: number): {
  label: string;
  tone: "ok" | "danger" | "warn";
} {
  if (differenceCents === 0) return { label: "Cuadra", tone: "ok" };
  if (differenceCents < 0) {
    return { label: `Falta $${(Math.abs(differenceCents) / 100).toFixed(2)}`, tone: "danger" };
  }
  return { label: `Sobra $${(differenceCents / 100).toFixed(2)}`, tone: "warn" };
}
