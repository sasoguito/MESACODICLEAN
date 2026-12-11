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
import { ServerWakeHost } from "@/features/net/ServerWakeHost";
import { OfflineSyncHost } from "@/features/sell/OfflineSyncHost";
import { BootScreen, dismissHtmlBootSplash } from "@/ui/BootScreen";
import { color } from "@/ui/theme";

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const { ready, retryBoot } = useSession();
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
    // Quita splash nativo y el HTML en cuanto hay BootScreen (no esperes fuentes).
    dismissHtmlBootSplash();
    void SplashScreen.hideAsync();
  }, []);

  if (!ready || !fontsLoaded) {
    return (
      <BootScreen
        onRetry={() => {
          void warmUp();
          void retryBoot();
        }}
      />
    );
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
