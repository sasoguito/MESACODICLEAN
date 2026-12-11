import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";

import { color, radius, space, type as typography } from "@/ui/theme";

type ToastTone = "ok" | "warn" | "danger";

const tones: Record<ToastTone, { bg: string; fg: string; border: string }> = {
  ok: { bg: color.okSoft, fg: color.ok, border: color.okSoft },
  warn: { bg: color.warnSoft, fg: color.warn, border: color.warnSoft },
  danger: { bg: color.dangerSoft, fg: color.danger, border: color.dangerSoft },
};

const AUTO_DISMISS_MS = 4500;

/** Reemplaza banners de éxito / aviso puntual. */
export function Toast({
  message,
  tone = "ok",
  onDismiss,
  accessibilityLabel,
}: {
  message: string;
  tone?: ToastTone;
  onDismiss?: () => void;
  accessibilityLabel?: string;
}) {
  const colors = tones[tone];

  useEffect(() => {
    if (!onDismiss) return;
    const timer = setTimeout(onDismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <View
      accessibilityRole="alert"
      accessibilityLabel={accessibilityLabel ?? message}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space[12],
        padding: space[12],
        borderRadius: radius.card,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
      }}>
      <Text style={[typography.label, { color: colors.fg, flex: 1 }]}>{message}</Text>
      {onDismiss ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar aviso"
          onPress={onDismiss}
          hitSlop={8}
          style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: space[4] }}>
          <Text style={[typography.caption, { color: colors.fg }]}>Cerrar</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
