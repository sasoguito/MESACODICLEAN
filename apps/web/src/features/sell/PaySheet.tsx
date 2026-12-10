import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { formatCents, pesosToCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ActionButton, Field, Segments } from "@/ui/ui";
import { Money } from "@/ui/Money";
import { color, fontFamily, radius, size, space, type as typography } from "@/ui/theme";

type PayMethod = "efectivo" | "codi";

export function PaySheet({
  total,
  received,
  onChangeReceived,
  onChargeCash,
  onChargeCodi,
}: {
  total: number;
  received: string;
  onChangeReceived: (value: string) => void;
  onChargeCash: () => void | Promise<void>;
  onChargeCodi: () => void | Promise<void>;
}) {
  const [method, setMethod] = useState<PayMethod>("efectivo");
  const receivedCents = pesosToCents(received);
  const change = receivedCents !== null && receivedCents >= total ? receivedCents - total : null;
  const exactPesos = (total / 100).toFixed(total % 100 === 0 ? 0 : 2);

  return (
    <View style={{ gap: space[12] }}>
      <Money cents={total} size="display" accessibilityLabel={`Total ${formatCents(total)}`} />
      <Segments
        value={method}
        options={[
          { id: "efectivo", label: "Efectivo" },
          { id: "codi", label: "CoDi" },
        ]}
        onChange={setMethod}
      />

      {method === "efectivo" ? (
        <>
          <Field
            label="Efectivo recibido"
            keyboardType="decimal-pad"
            value={received}
            onChangeText={onChangeReceived}
            placeholder={formatCents(total)}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Denominación Exacto"
              onPress={() => onChangeReceived(exactPesos)}
              style={{
                paddingHorizontal: space[12],
                paddingVertical: space[8],
                borderRadius: radius.control,
                backgroundColor: color.surface,
              }}>
              <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>Exacto</Text>
            </Pressable>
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
            <Text
              accessibilityLabel={`Cambio ${formatCents(change)}`}
              style={[typography.h2, typography.money, { color: color.ok }]}>
              {`Cambio ${formatCents(change)}`}
            </Text>
          ) : null}
          <ActionButton label={`Cobrar ${formatCents(total)}`} onPress={onChargeCash} />
        </>
      ) : (
        <ActionButton tone="codi" label="Cobrar con CoDi" onPress={onChargeCodi} />
      )}
    </View>
  );
}

/** Altura del botón CoDi queda en theme.size.codiHeight (56). */
export const CODI_BUTTON_HEIGHT = size.codiHeight;
