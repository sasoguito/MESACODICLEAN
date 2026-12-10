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

import { SessionProvider, useSession } from "@/auth/session";
import { ServerWakeHost } from "@/features/net/ServerWakeHost";
import { OfflineSyncHost } from "@/features/sell/OfflineSyncHost";
import { rules } from "@/logic/rules";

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
    if (ready && fontsLoaded) void SplashScreen.hideAsync();
  }, [ready, fontsLoaded]);

  if (!ready || !fontsLoaded) return null;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: rules.canvas },
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <OfflineSyncHost />
      <RootStack />
      <ServerWakeHost />
    </SessionProvider>
  );
}
