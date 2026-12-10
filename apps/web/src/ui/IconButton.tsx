import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text } from "react-native";

import { color, radius, size, type as typography } from "@/ui/theme";

export function IconButton({
  label,
  onPress,
  children,
  disabled,
  busy,
  tone = "ghost",
  accessibilityState,
}: {
  /** Nombre accesible obligatorio. */
  label: string;
  onPress: () => void | Promise<void>;
  children?: ReactNode;
  disabled?: boolean;
  busy?: boolean;
  tone?: "ghost" | "surface" | "ink";
  accessibilityState?: { selected?: boolean; disabled?: boolean; busy?: boolean };
}) {
  const backgroundColor =
    tone === "ink" ? color.ink : tone === "surface" ? color.surface : "transparent";
  const foreground = tone === "ink" ? color.bg : color.ink;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled || busy), ...accessibilityState }}
      disabled={disabled || busy}
      onPress={() => {
        void onPress();
      }}
      style={{
        width: size.iconButton,
        height: size.iconButton,
        borderRadius: radius.pill,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor,
        opacity: disabled || busy ? 0.55 : 1,
      }}>
      {busy ? (
        <ActivityIndicator color={foreground} />
      ) : children ? (
        children
      ) : (
        <Text style={[typography.label, { color: foreground }]}>{label.slice(0, 1)}</Text>
      )}
    </Pressable>
  );
}
