import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { CashCutOut, StallOut } from "@/api/types";
import { differencePill, groupCutsByWeek } from "@/logic/cutsByWeek";
import { formatCents } from "@/logic/money";
import { EmptyState } from "@/ui/EmptyState";
import { Pill } from "@/ui/Pill";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

export function WeeklyCutsPanel({
  cuts,
  stalls,
  timezone,
  saleYmds = [],
}: {
  cuts: CashCutOut[];
  stalls: StallOut[];
  timezone: string;
  saleYmds?: string[];
}) {
  const weeks = useMemo(
    () => groupCutsByWeek(cuts, timezone, saleYmds),
    [cuts, timezone, saleYmds],
  );
  const [openWeek, setOpenWeek] = useState<string | null>(null); // null = primera abierta
  const stallName = useMemo(() => {
    const map: Record<string, string> = {};
    for (const stall of stalls) map[stall.id] = stall.name;
    return map;
  }, [stalls]);

  const thisWeek = weeks[0];
  const thisWeekShort = thisWeek
    ? thisWeek.cuts.reduce((sum, cut) => sum + Math.min(0, cut.difference_cents), 0)
    : 0;

  if (weeks.length === 0) {
    return <EmptyState title="Aún no hay cortes" message="Cuando cierres el día, verás el resumen aquí." />;
  }

  return (
    <View style={{ gap: space[12] }}>
      <Text style={typography.body}>
        Esta semana:{" "}
        {thisWeekShort < 0
          ? `faltan ${formatCents(Math.abs(thisWeekShort))} en total`
          : thisWeek && thisWeek.sumDifferenceCents > 0
            ? `sobran ${formatCents(thisWeek.sumDifferenceCents)} en total`
            : "los cortes cuadran"}
      </Text>
      {weeks.map((week) => {
        const open =
          openWeek === week.weekStartYmd ||
          (openWeek === null && week.weekStartYmd === thisWeek?.weekStartYmd);
        return (
          <View
            key={week.weekStartYmd}
            style={{
              borderWidth: 1,
              borderColor: color.line,
              borderRadius: radius.card,
              overflow: "hidden",
            }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Semana ${week.label}`}
              onPress={() =>
                setOpenWeek((current) => {
                  const isOpen =
                    current === week.weekStartYmd ||
                    (current === null && week.weekStartYmd === thisWeek?.weekStartYmd);
                  return isOpen ? "" : week.weekStartYmd;
                })
              }
              style={{
                padding: space[12],
                backgroundColor: color.surface,
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                gap: space[8],
              }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>
                  {week.label}
                </Text>
                <Text style={[typography.caption, { color: color.muted }]}>
                  {week.balancedCount} cuadran · {week.shortCount} faltan · {week.overCount} sobran
                </Text>
              </View>
              <Text style={[typography.caption, { color: color.muted }]}>{open ? "▾" : "▸"}</Text>
            </Pressable>
            {open ? (
              <View style={{ padding: space[12], gap: space[12] }}>
                {week.daysWithoutCut.length > 0 ? (
                  <Text style={[typography.caption, { color: color.warn }]}>
                    Días sin corte: {week.daysWithoutCut.join(", ")}
                  </Text>
                ) : null}
                {week.cuts.map((cut) => {
                  const pill = differencePill(cut.difference_cents);
                  const day = new Intl.DateTimeFormat("es-MX", {
                    timeZone: timezone,
                    day: "numeric",
                    month: "short",
                  }).format(new Date(cut.created_at));
                  return (
                    <View key={cut.id} style={{ gap: space[8] }}>
                      <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>
                        {day} · {stallName[cut.stall_id] ?? "Puesto"}
                      </Text>
                      <Text style={[typography.caption, { color: color.muted }]}>
                        Esperado {formatCents(cut.expected_cash_cents)} · Contado{" "}
                        {formatCents(cut.counted_cash_cents)}
                      </Text>
                      <Pill label={pill.label} tone={pill.tone} />
                      {cut.reason ? (
                        <Text style={[typography.caption, { color: color.muted }]}>
                          Motivo: {cut.reason}
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
