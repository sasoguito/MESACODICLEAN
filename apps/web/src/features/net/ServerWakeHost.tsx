import { useEffect, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeServerWake } from "@/api/client";
import { useSession } from "@/auth/session";
import { Banner } from "@/ui/ui";

/**
 * Banner de mid-sesión si el servidor tarda (Render free).
 * El arranque usa `BootScreen` (mensaje por tiempo); aquí no se duplica warmUp.
 */
export function ServerWakeHost() {
  const insets = useSafeAreaInsets();
  const { ready } = useSession();
  const [waking, setWaking] = useState(false);

  useEffect(() => subscribeServerWake(setWaking), []);

  // Durante el boot, BootScreen ya muestra el aviso por elapsedMs.
  if (!ready || !waking) return null;

  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: insets.top + 8,
        left: 12,
        right: 12,
        zIndex: 1000,
      }}>
      <Banner text="Despertando el servidor, puede tardar unos segundos" />
    </View>
  );
}
