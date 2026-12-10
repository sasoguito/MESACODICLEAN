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
import { rules } from "@/logic/rules";

export const font = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
};

export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function BackButton({ fallback, onPress }: { fallback?: Href; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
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
    <View style={[styles.banner, tone === "error" && styles.bannerError, tone === "ok" && styles.bannerOk]}>
      <Text style={styles.bannerText}>{text}</Text>
    </View>
  );
}

export function Field({
  label,
  optional,
  ...props
}: TextInputProps & { label: string; optional?: boolean }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
        {optional ? " (opcional)" : ""}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={rules.muted}
        style={styles.input}
        {...props}
      />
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
  tone?: "black" | "codi" | "outline";
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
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
        tone === "codi" ? styles.codi : tone === "outline" ? styles.outline : styles.black,
        (disabled || busy) && styles.disabled,
      ]}>
      {busy ? (
        <ActivityIndicator color={tone === "outline" ? rules.ink : rules.paper} />
      ) : (
        <Text style={[styles.buttonText, tone === "outline" && styles.outlineText]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Avatar({
  name,
  photoUrl,
  size = 72,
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
        style={{ width: size, height: size, borderRadius: size / 2 }}
        cachePolicy="memory-disk"
        recyclingKey={recyclingKey ?? photoUrl}
        contentFit="cover"
        accessibilityLabel={`Foto de ${name}`}
      />
    );
  }
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.38 }]}>{initialOf(name)}</Text>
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
  screen: { flex: 1, backgroundColor: rules.canvas },
  title: { fontFamily: font.bold, fontSize: 28, color: rules.ink },
  muted: { fontFamily: font.regular, fontSize: 14, color: rules.muted },
  back: { minHeight: 44, justifyContent: "center" },
  backText: { fontFamily: font.semibold, fontSize: 16, color: rules.ink },
  banner: { backgroundColor: rules.paper, borderRadius: rules.radius, padding: 12, borderWidth: 1, borderColor: rules.line },
  bannerError: { backgroundColor: "#FEF3F2", borderColor: "#FECDCA" },
  bannerOk: { backgroundColor: "#ECFDF3", borderColor: "#ABEFC6" },
  bannerText: { fontFamily: font.medium, color: rules.ink, fontSize: 14 },
  field: { gap: 6 },
  label: { fontFamily: font.medium, fontSize: 13, color: rules.muted },
  input: {
    height: 52,
    borderRadius: rules.radius,
    borderWidth: 1,
    borderColor: rules.line,
    backgroundColor: rules.paper,
    paddingHorizontal: 14,
    fontFamily: font.regular,
    fontSize: 16,
    color: rules.ink,
  },
  button: {
    height: rules.cobrarHeight,
    borderRadius: rules.radius,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
  },
  black: { backgroundColor: rules.ink },
  codi: { backgroundColor: rules.codiColor, height: rules.codiHeight },
  outline: { backgroundColor: rules.paper, borderWidth: 1, borderColor: rules.ink },
  disabled: { opacity: 0.55 },
  buttonText: { color: rules.paper, fontFamily: font.semibold, fontSize: 17 },
  outlineText: { color: rules.ink },
  avatar: { backgroundColor: rules.soft, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: font.semibold, color: rules.ink },
  segments: { flexDirection: "row", backgroundColor: rules.soft, borderRadius: rules.radius, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  segmentOn: { backgroundColor: rules.paper },
  segmentText: { fontFamily: font.medium, fontSize: 12, color: rules.muted, textAlign: "center" },
  segmentTextOn: { fontFamily: font.semibold, color: rules.ink },
  card: {
    backgroundColor: rules.paper,
    borderRadius: rules.radius,
    borderWidth: 1,
    borderColor: rules.line,
    padding: 14,
    gap: 6,
  },
});
