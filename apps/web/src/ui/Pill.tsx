import { Text, View, type StyleProp, type ViewStyle } from "react-native";

import { color, radius, space, type as typography } from "@/ui/theme";

type PillTone = "neutral" | "ok" | "warn" | "danger" | "codi";

const tones: Record<PillTone, { bg: string; fg: string }> = {
  neutral: { bg: color.surface, fg: color.ink },
  ok: { bg: color.okSoft, fg: color.ok },
  warn: { bg: color.warnSoft, fg: color.warn },
  danger: { bg: color.dangerSoft, fg: color.danger },
  codi: { bg: "#FFF1E6", fg: color.codi },
};

export function Pill({
  label,
  tone = "neutral",
  accessibilityLabel,
  style,
}: {
  label: string;
  tone?: PillTone;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = tones[tone];
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        {
          alignSelf: "flex-start",
          paddingHorizontal: space[12],
          paddingVertical: space[4],
          borderRadius: radius.pill,
          backgroundColor: colors.bg,
        },
        style,
      ]}>
      <Text style={[typography.caption, { color: colors.fg }]}>{label}</Text>
    </View>
  );
}
