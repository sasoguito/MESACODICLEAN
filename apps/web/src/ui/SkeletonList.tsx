import { View } from "react-native";

import { Skeleton } from "@/ui/Skeleton";
import { space } from "@/ui/theme";

/** Filas skeleton para listas (ventas, empleados, productos). */
export function SkeletonList({
  count = 5,
  accessibilityLabel = "Cargando lista",
}: {
  count?: number;
  accessibilityLabel?: string;
}) {
  return (
    <View accessibilityLabel={accessibilityLabel} style={{ gap: space[12] }}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: space[12] }}>
          <Skeleton width={56} height={56} round="pill" accessibilityLabel={`${accessibilityLabel} foto ${index + 1}`} />
          <View style={{ flex: 1, gap: space[8] }}>
            <Skeleton height={14} width="70%" accessibilityLabel={`${accessibilityLabel} título ${index + 1}`} />
            <Skeleton height={12} width="40%" accessibilityLabel={`${accessibilityLabel} detalle ${index + 1}`} />
          </View>
        </View>
      ))}
    </View>
  );
}
