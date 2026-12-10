import { Text, View } from "react-native";

import { EmptyState } from "@/ui/EmptyState";
import { Skeleton } from "@/ui/Skeleton";
import { color, fontFamily, space, type as typography } from "@/ui/theme";

export type BarChartDatum = {
  label: string;
  value: number;
  highlight?: boolean;
};

export function BarChart({
  data,
  format = (n) => String(n),
  height = 140,
  loading = false,
  emptyTitle = "Sin datos",
  emptyMessage = "Aún no hay ventas en este periodo.",
  accessibilityLabel,
}: {
  data: BarChartDatum[];
  format?: (n: number) => string;
  height?: number;
  loading?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  accessibilityLabel?: string;
}) {
  if (loading) {
    return (
      <View style={{ gap: space[8] }} accessibilityLabel="Cargando gráfica">
        <Skeleton height={height} round="card" />
      </View>
    );
  }

  const max = Math.max(0, ...data.map((item) => item.value));
  if (data.length === 0 || max === 0) {
    return <EmptyState title={emptyTitle} message={emptyMessage} />;
  }

  const peak = data.reduce((best, item) => (item.value > best.value ? item : best), data[0]!);
  const summary =
    accessibilityLabel ??
    `Mejor: ${peak.label}, ${format(peak.value)}`;

  const chartHeight = Math.max(80, height - 36);

  return (
    <View accessibilityLabel={summary} style={{ gap: space[8] }}>
      <View
        style={{
          height: chartHeight,
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 4,
        }}>
        {data.map((item) => {
          const ratio = item.value / max;
          const barH = item.value > 0 ? Math.max(2, Math.round(ratio * (chartHeight - 22))) : 0;
          const showValue = item.value === peak.value;
          return (
            <View key={item.label} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
              {showValue ? (
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: fontFamily.medium,
                    fontSize: 10,
                    lineHeight: 12,
                    color: color.muted,
                    marginBottom: 2,
                  }}>
                  {format(item.value)}
                </Text>
              ) : (
                <View style={{ height: 14 }} />
              )}
              <View
                style={{
                  width: "80%",
                  maxWidth: 28,
                  height: barH,
                  borderRadius: 4,
                  backgroundColor: item.highlight ? color.codi : color.ink,
                  opacity: item.highlight ? 1 : 0.55,
                }}
              />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {data.map((item) => (
          <Text
            key={`l-${item.label}`}
            numberOfLines={1}
            style={[
              typography.caption,
              {
                flex: 1,
                textAlign: "center",
                fontSize: 10,
                color: item.highlight ? color.ink : color.muted,
                fontFamily: item.highlight ? fontFamily.semibold : fontFamily.medium,
              },
            ]}>
            {item.label}
          </Text>
        ))}
      </View>
    </View>
  );
}
