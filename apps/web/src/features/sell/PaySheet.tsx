import { Pressable, Text, View } from "react-native";

import { formatCents, pesosToCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ActionButton, Field } from "@/ui/ui";
import { Money } from "@/ui/Money";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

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
    <View style={{ gap: space[8] }}>
      {showCashForm ? (
        <>
          <Field
            label="Efectivo recibido"
            keyboardType="decimal-pad"
            value={received}
            onChangeText={onChangeReceived}
            placeholder={formatCents(total)}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
            {rules.cashQuick.map((pesos) => (
              <Pressable
                key={pesos}
                accessibilityRole="button"
                accessibilityLabel={`Denominación ${pesos}`}
                onPress={() => onChangeReceived(String(Math.max(pesos, Math.ceil(total / 100))))}
                style={{
                  paddingHorizontal: space[12],
                  paddingVertical: space[8],
                  borderRadius: radius.control,
                  backgroundColor: color.surface,
                }}>
                <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>${pesos}</Text>
              </Pressable>
            ))}
          </View>
          {change !== null ? (
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: space[8] }}>
              <Text style={[typography.h2, { color: color.ok }]}>Cambio</Text>
              <Money cents={change} size="h2" tone="ok" />
            </View>
          ) : null}
        </>
      ) : null}
      <ActionButton label="Cobrar" onPress={showCashForm ? onChargeCash : async () => onOpenCash()} />
      <ActionButton tone="codi" label="Cobrar con CoDi" onPress={onChargeCodi} />
    </View>
  );
}
