import { View, type StyleProp, type ViewStyle } from "react-native";

import { color, radius, space } from "@/ui/theme";

export function Skeleton({
  width = "100%",
  height = 16,
  round = "control",
  accessibilityLabel = "Cargando",
  style,
}: {
  width?: number | `${number}%` | "100%";
  height?: number;
  round?: "control" | "card" | "pill";
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const borderRadius = round === "pill" ? radius.pill : round === "card" ? radius.card : radius.control;
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="progressbar"
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: color.surface,
        },
        style,
      ]}
    />
  );
}

export function SkeletonGrid({
  count = 6,
  tileHeight = 160,
  accessibilityLabel = "Cargando productos",
}: {
  count?: number;
  tileHeight?: number;
  accessibilityLabel?: string;
}) {
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={{ flexDirection: "row", flexWrap: "wrap", gap: space[12] }}>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton
          key={index}
          width="47%"
          height={tileHeight}
          round="card"
          accessibilityLabel={`${accessibilityLabel} ${index + 1}`}
        />
      ))}
    </View>
  );
}
