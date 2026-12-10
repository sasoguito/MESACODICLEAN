import { useEffect, useState } from "react";
import { View } from "react-native";

import { subscribeServerWake, warmUp } from "@/api/client";
import { Banner } from "@/ui/ui";

/** Arranca `warmUp()` al montar y muestra el banner si el servidor tarda más de 4 s. */
export function ServerWakeHost() {
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeServerWake(setWaking);
    void warmUp();
    return unsubscribe;
  }, []);

  if (!waking) return null;

  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 48,
        left: 12,
        right: 12,
        zIndex: 1000,
      }}>
      <Banner text="Despertando el servidor, puede tardar unos segundos" />
    </View>
  );
}
