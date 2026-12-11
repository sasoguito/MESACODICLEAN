import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { warmUp } from "@/api/client";
import { SessionProvider, useSession } from "@/auth/session";
import { BootLoading } from "@/features/net/BootLoading";
import { ServerWakeHost } from "@/features/net/ServerWakeHost";
import { OfflineSyncHost } from "@/features/sell/OfflineSyncHost";
import { color } from "@/ui/theme";

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const { ready } = useSession();
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    void warmUp();
  }, []);

  useEffect(() => {
    // Oculta el splash nativo en cuanto hay algo que pintar (BootLoading o app).
    if (fontsLoaded) void SplashScreen.hideAsync();
  }, [fontsLoaded]);

  if (!ready || !fontsLoaded) {
    // En arranque mostramos "Despertando…" de inmediato (Render free); no esperar el banner de 4 s.
    return <BootLoading waking fontsReady={Boolean(fontsLoaded)} />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.bg },
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <OfflineSyncHost />
        <RootStack />
        <ServerWakeHost />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
