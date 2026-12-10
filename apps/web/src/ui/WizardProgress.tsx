import { Text, View } from "react-native";

import { color, radius, space, type as typography } from "@/ui/theme";

/** Barra de progreso para asistentes (Pey / WhatsApp). */
export function WizardProgress({
  step,
  total,
  label,
}: {
  step: number;
  total: number;
  label?: string;
}) {
  const current = Math.min(Math.max(step + 1, 1), total);
  const ratio = current / total;
  return (
    <View style={{ gap: space[8] }} accessibilityLabel={label ?? `Paso ${current} de ${total}`}>
      <Text style={[typography.caption, { color: color.muted }]}>
        {label ?? `Paso ${current} de ${total}`}
      </Text>
      <View
        style={{
          height: 8,
          borderRadius: radius.pill,
          backgroundColor: color.surface,
          overflow: "hidden",
        }}>
        <View
          style={{
            width: `${Math.round(ratio * 100)}%`,
            height: "100%",
            backgroundColor: color.ink,
            borderRadius: radius.pill,
          }}
        />
      </View>
    </View>
  );
}
