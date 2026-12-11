import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { bootMessage, bootShowRetry } from "@/logic/bootStrategy";
import { ActionButton } from "@/ui/ui";
import { color, fontFamily, space, type as typography } from "@/ui/theme";

/** Quita el splash HTML (`+html.tsx`) en cuanto React pinta algo. */
export function dismissHtmlBootSplash() {
  if (typeof document === "undefined") return;
  document.getElementById("mesa-boot-splash")?.remove();
}

/**
 * Pantalla de arranque con marca MESA.
 * El aviso "Despertando…" y "Reintentar" dependen solo del tiempo transcurrido
 * (antes pedían fuentes/`waking` y el mensaje no aparecía aunque pasaran 90 s).
 */
export function BootScreen({ onRetry }: { onRetry?: () => void }) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    dismissHtmlBootSplash();
  }, []);

  useEffect(() => {
    const started = Date.now();
    const tick = () => setElapsedMs(Date.now() - started);
    const id = setInterval(tick, 250);
    const first = setTimeout(tick, 0);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [attempt]);

  const message = bootMessage(elapsedMs);
  const showRetry = bootShowRetry(elapsedMs);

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
      {showRetry && onRetry ? (
        <View style={{ marginTop: space[8], minWidth: 200 }}>
          <ActionButton
            label="Reintentar"
            tone="outline"
            onPress={() => {
              setAttempt((n) => n + 1);
              onRetry();
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
