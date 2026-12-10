import { Pressable, Text } from "react-native";

import { color, radius, space, type as typography } from "@/ui/theme";

export function OfflinePill({
  pending,
  offline = false,
  onPress,
  accessibilityLabel,
}: {
  pending: number;
  offline?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  if (pending <= 0 && !offline) return null;

  const text = offline
    ? pending > 0
      ? `● Sin conexión · ${pending} pendientes`
      : "● Sin conexión"
    : `● ${pending} pendientes`;

  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={accessibilityLabel ?? text}
      onPress={onPress}
      disabled={!onPress}
      style={{
        paddingHorizontal: space[12],
        paddingVertical: space[8],
        borderRadius: radius.pill,
        backgroundColor: offline ? color.warnSoft : color.surface,
        borderWidth: 1,
        borderColor: offline ? color.warnSoft : color.line,
      }}>
      <Text style={[typography.caption, { color: offline ? color.warn : color.ink }]}>{text}</Text>
    </Pressable>
  );
}
