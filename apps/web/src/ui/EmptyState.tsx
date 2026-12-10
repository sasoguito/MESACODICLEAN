import { Text, View } from "react-native";

import { ActionButton } from "@/ui/ui";
import { color, space, type as typography } from "@/ui/theme";

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
  accessibilityLabel,
}: {
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <View
      accessibilityLabel={accessibilityLabel ?? title}
      style={{ gap: space[12], paddingVertical: space[24], alignItems: "flex-start" }}>
      <Text style={typography.h2}>{title}</Text>
      {message ? <Text style={[typography.body, { color: color.muted }]}>{message}</Text> : null}
      {actionLabel && onAction ? <ActionButton label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}
