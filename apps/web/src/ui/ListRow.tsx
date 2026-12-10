import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { color, space, type as typography } from "@/ui/theme";

export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const label = accessibilityLabel ?? (subtitle ? `${title}. ${subtitle}` : title);
  const body = (
    <>
      {leading}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={typography.label}>{title}</Text>
        {subtitle ? <Text style={[typography.caption, { color: color.muted }]}>{subtitle}</Text> : null}
      </View>
      {trailing}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: space[12],
          minHeight: 56,
          paddingVertical: space[12],
          borderBottomWidth: 1,
          borderBottomColor: color.line,
        }}>
        {body}
      </Pressable>
    );
  }

  return (
    <View
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space[12],
        minHeight: 56,
        paddingVertical: space[12],
        borderBottomWidth: 1,
        borderBottomColor: color.line,
      }}>
      {body}
    </View>
  );
}
