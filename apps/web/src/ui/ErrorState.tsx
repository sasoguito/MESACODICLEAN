import { Text, View } from "react-native";

import { ActionButton } from "@/ui/ui";
import { color, radius, space, type as typography } from "@/ui/theme";

export function ErrorState({
  message,
  onRetry,
  retryLabel = "Reintentar",
  accessibilityLabel,
}: {
  message: string;
  onRetry: () => void;
  retryLabel?: string;
  accessibilityLabel?: string;
}) {
  return (
    <View
      accessibilityLabel={accessibilityLabel ?? message}
      style={{
        gap: space[12],
        padding: space[16],
        borderRadius: radius.card,
        backgroundColor: color.dangerSoft,
        borderWidth: 1,
        borderColor: color.dangerSoft,
      }}>
      <Text style={[typography.body, { color: color.danger }]}>{message}</Text>
      <ActionButton label={retryLabel} onPress={onRetry} tone="outline" />
    </View>
  );
}
