import { ActivityIndicator, Text, View } from "react-native";

import { bootMessage } from "@/features/net/bootMessage";
import { color, fontFamily, space, type as typography } from "@/ui/theme";

export { bootMessage };

/** Pantalla de arranque: evita el blanco vacío mientras fuentes/sesión/servidor listos. */
export function BootLoading({ waking, fontsReady }: { waking: boolean; fontsReady: boolean }) {
  const message = bootMessage(waking, fontsReady);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={message}
      style={{
        flex: 1,
        backgroundColor: color.bg,
        alignItems: "center",
        justifyContent: "center",
        padding: space[24],
        gap: space[16],
      }}>
      <Text
        style={{
          fontFamily: fontFamily.bold,
          fontSize: 40,
          lineHeight: 44,
          color: color.ink,
          letterSpacing: 1,
        }}>
        MESA
      </Text>
      <ActivityIndicator size="large" color={color.ink} />
      <Text style={[typography.body, { color: color.muted, textAlign: "center", maxWidth: 280 }]}>
        {message}
      </Text>
    </View>
  );
}
