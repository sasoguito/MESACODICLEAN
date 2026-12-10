import { Pressable, Text, View } from "react-native";

import { formatCents, pesosToCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ActionButton, Field, font } from "@/ui/ui";

export function PaySheet({
  total,
  received,
  onChangeReceived,
  onChargeCash,
  onChargeCodi,
  showCashForm,
  onOpenCash,
}: {
  total: number;
  received: string;
  onChangeReceived: (value: string) => void;
  onChargeCash: () => void | Promise<void>;
  onChargeCodi: () => void | Promise<void>;
  showCashForm: boolean;
  onOpenCash: () => void;
}) {
  const receivedCents = pesosToCents(received);
  const change = receivedCents !== null && receivedCents >= total ? receivedCents - total : null;

  return (
    <View style={{ gap: 8 }}>
      {showCashForm ? (
        <>
          <Field
            label="Efectivo recibido"
            keyboardType="decimal-pad"
            value={received}
            onChangeText={onChangeReceived}
            placeholder={formatCents(total)}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {rules.cashQuick.map((pesos) => (
              <Pressable
                key={pesos}
                accessibilityRole="button"
                accessibilityLabel={`Denominación ${pesos}`}
                onPress={() => onChangeReceived(String(Math.max(pesos, Math.ceil(total / 100))))}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 12,
                  backgroundColor: rules.soft,
                }}>
                <Text style={{ fontFamily: font.semibold }}>${pesos}</Text>
              </Pressable>
            ))}
          </View>
          {change !== null ? (
            <Text style={{ fontFamily: font.semibold, fontSize: 18 }}>Cambio {formatCents(change)}</Text>
          ) : null}
        </>
      ) : null}
      <ActionButton label="Cobrar" onPress={showCashForm ? onChargeCash : async () => onOpenCash()} />
      <ActionButton tone="codi" label="Cobrar con CoDi" onPress={onChargeCodi} />
    </View>
  );
}
