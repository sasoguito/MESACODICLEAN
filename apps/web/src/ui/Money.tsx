import { Text, type StyleProp, type TextStyle } from "react-native";

import { formatCents } from "@/logic/money";
import { color, type as typography } from "@/ui/theme";

type MoneyTone = "ink" | "ok" | "muted" | "codi" | "danger";
type MoneySize = "display" | "h2" | "body" | "label" | "caption";

const toneColor: Record<MoneyTone, string> = {
  ink: color.ink,
  ok: color.ok,
  muted: color.muted,
  codi: color.codi,
  danger: color.danger,
};

const sizeStyle: Record<MoneySize, TextStyle> = {
  display: typography.display,
  h2: typography.h2,
  body: typography.body,
  label: typography.label,
  caption: typography.caption,
};

export function Money({
  cents,
  size = "body",
  tone = "ink",
  accessibilityLabel,
  style,
}: {
  cents: number;
  size?: MoneySize;
  tone?: MoneyTone;
  accessibilityLabel?: string;
  style?: StyleProp<TextStyle>;
}) {
  const label = formatCents(cents);
  return (
    <Text
      accessibilityLabel={accessibilityLabel ?? label}
      maxFontSizeMultiplier={size === "display" ? 1.35 : 1.6}
      style={[sizeStyle[size], typography.money, { color: toneColor[tone] }, style]}>
      {label}
    </Text>
  );
}
