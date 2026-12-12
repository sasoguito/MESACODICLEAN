import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";

import { initialOf } from "@/logic/guide";
import { color, fontFamily, radius, size, space, type as typography } from "@/ui/theme";

/** @deprecated Prefer `fontFamily` from `@/ui/theme`. */
export const font = fontFamily;

export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.screen, style]}>
      <View style={styles.screenInner}>{children}</View>
    </View>
  );
}

export function BackButton({ fallback, onPress }: { fallback?: Href; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Atrás"
      onPress={() => {
        if (onPress) {
          onPress();
          return;
        }
        if (router.canGoBack()) router.back();
        else if (fallback) router.replace(fallback);
      }}
      style={styles.back}>
      <Text style={styles.backText}>Atrás</Text>
    </Pressable>
  );
}

export function Title({ children }: { children: string }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Muted({ children }: { children: string }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function Banner({ text, tone = "info" }: { text: string; tone?: "info" | "error" | "ok" }) {
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={text}
      style={[styles.banner, tone === "error" && styles.bannerError, tone === "ok" && styles.bannerOk]}>
      <Text
        style={[
          styles.bannerText,
          tone === "error" && { color: color.danger },
          tone === "ok" && { color: color.ok },
        ]}>
        {text}
      </Text>
    </View>
  );
}

export function Field({
  label,
  optional,
  right,
  ...props
}: TextInputProps & { label: string; optional?: boolean; right?: ReactNode }) {
  const displayLabel = `${label}${optional ? " (opcional)" : ""}`;
  const inputLabel = label.endsWith("*")
    ? `${label.slice(0, -1)}, obligatorio`
    : displayLabel;
  const input = (
    <TextInput
      accessibilityLabel={inputLabel}
      placeholderTextColor={color.muted}
      style={right ? styles.inputBare : styles.input}
      maxFontSizeMultiplier={2}
      {...props}
    />
  );

  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {displayLabel}
      </Text>
      {right ? (
        <View style={styles.inputRow}>
          {input}
          <View style={styles.inputRight}>{right}</View>
        </View>
      ) : (
        input
      )}
    </View>
  );
}

export function ActionButton({
  label,
  onPress,
  tone = "black",
  disabled,
}: {
  label: string;
  onPress: () => void | Promise<void>;
  tone?: "black" | "codi" | "outline" | "danger";
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const spinnerColor = tone === "outline" ? color.ink : color.bg;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={() => {
        const result = onPress();
        if (result && typeof (result as Promise<void>).then === "function") {
          setBusy(true);
          void Promise.resolve(result).finally(() => setBusy(false));
        }
      }}
      style={[
        styles.button,
        tone === "codi"
          ? styles.codi
          : tone === "outline"
            ? styles.outline
            : tone === "danger"
              ? styles.danger
              : styles.black,
        (disabled || busy) && styles.disabled,
      ]}>
      {busy ? (
        <ActivityIndicator color={spinnerColor} />
      ) : (
        <Text
          maxFontSizeMultiplier={1.4}
          style={[styles.buttonText, tone === "outline" && styles.outlineText]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Avatar({
  name,
  photoUrl,
  size: avatarSize = 72,
  recyclingKey,
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
  recyclingKey?: string;
}) {
  if (photoUrl) {
    return (
      <Image
        source={{ uri: photoUrl }}
        style={{ width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2 }}
        cachePolicy="memory-disk"
        recyclingKey={recyclingKey ?? photoUrl}
        contentFit="cover"
        accessibilityLabel={`Foto de ${name}`}
      />
    );
  }
  return (
    <View style={[styles.avatar, { width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: avatarSize * 0.38 }]}>{initialOf(name)}</Text>
    </View>
  );
}

export function Segments<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
}) {
  return (
    <View style={styles.segments}>
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            onPress={() => onChange(option.id)}
            style={[styles.segment, selected && styles.segmentOn]}>
            <Text style={[styles.segmentText, selected && styles.segmentTextOn]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  /** Contenedor centrado: web 480 px; teléfono estrecho (360) usa todo el ancho. */
  screenInner: { flex: 1, width: "100%", maxWidth: 480, alignSelf: "center" },
  title: { ...typography.title },
  muted: { ...typography.label, color: color.muted },
  back: { minHeight: 44, justifyContent: "center", paddingVertical: space[4] },
  backText: { ...typography.body, fontFamily: fontFamily.semibold },
  banner: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    padding: space[12],
    borderWidth: 1,
    borderColor: color.line,
  },
  bannerError: { backgroundColor: color.dangerSoft, borderColor: color.dangerSoft },
  bannerOk: { backgroundColor: color.okSoft, borderColor: color.okSoft },
  bannerText: { ...typography.label },
  field: { gap: space[8] },
  label: { ...typography.caption },
  input: {
    height: size.controlHeight,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
    paddingHorizontal: space[12],
    fontFamily: fontFamily.regular,
    fontSize: 16,
    color: color.ink,
  },
  inputRow: {
    height: size.controlHeight,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: space[12],
    paddingRight: space[4],
  },
  inputBare: {
    flex: 1,
    height: size.controlHeight,
    paddingHorizontal: 0,
    fontFamily: fontFamily.regular,
    fontSize: 16,
    color: color.ink,
  },
  inputRight: {
    minWidth: size.iconButton,
    minHeight: size.iconButton,
    alignItems: "center",
    justifyContent: "center",
  },
  button: {
    height: size.cobrarHeight,
    borderRadius: radius.control,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
  },
  black: { backgroundColor: color.ink },
  codi: { backgroundColor: color.codi, height: size.codiHeight },
  outline: { backgroundColor: color.bg, borderWidth: 1, borderColor: color.ink },
  danger: { backgroundColor: color.danger },
  disabled: { opacity: 0.55 },
  buttonText: { color: color.bg, fontFamily: fontFamily.semibold, fontSize: 17 },
  outlineText: { color: color.ink },
  avatar: { backgroundColor: color.surface, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fontFamily.semibold, color: color.ink },
  segments: {
    flexDirection: "row",
    backgroundColor: color.surface,
    borderRadius: radius.control,
    padding: space[4],
    gap: space[4],
  },
  segment: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[4],
  },
  segmentOn: { backgroundColor: color.bg },
  segmentText: { ...typography.caption, textAlign: "center" },
  segmentTextOn: { fontFamily: fontFamily.semibold, color: color.ink },
  card: {
    backgroundColor: color.bg,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.line,
    padding: space[12],
    gap: space[8],
  },
});
