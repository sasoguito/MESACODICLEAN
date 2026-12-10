import { useMemo } from "react";
import { Image, Text, View } from "react-native";

import type { PaymentIntentOut } from "@/api/types";
import { ActionButton, font } from "@/ui/ui";

export function CodiSheet({
  intent,
  onVerify,
  onCancel,
}: {
  intent: PaymentIntentOut;
  onVerify: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const qr = useMemo(() => {
    const raw = intent.qr_image_base64;
    if (!raw) return null;
    return raw.startsWith("data:") ? raw : `data:image/png;base64,${raw}`;
  }, [intent.qr_image_base64]);

  return (
    <View style={{ alignItems: "center", gap: 8 }}>
      {qr ? (
        <Image source={{ uri: qr }} style={{ width: 180, height: 180 }} accessibilityLabel="Código QR CoDi" />
      ) : (
        <Text selectable style={{ fontFamily: font.regular }}>
          {intent.qr_string}
        </Text>
      )}
      <Text style={{ fontFamily: font.medium }}>{intent.status}</Text>
      <ActionButton label="Ya pagué, verificar" onPress={onVerify} />
      <ActionButton tone="outline" label="Cancelar" onPress={onCancel} />
    </View>
  );
}
