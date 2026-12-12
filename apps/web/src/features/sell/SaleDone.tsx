import { Text, View } from "react-native";

import type { SaleOut } from "@/api/types";
import { formatCents } from "@/logic/money";
import { ActionButton } from "@/ui/ui";
import { Money } from "@/ui/Money";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

export function SaleDone({
  sale,
  creditCustomerName,
  onNewSale,
}: {
  sale: SaleOut;
  creditCustomerName?: string | null;
  onNewSale: () => void;
}) {
  const isCredit = sale.payment_method === "credit" || Boolean(creditCustomerName);
  const title = isCredit
    ? `Fiado a ${creditCustomerName?.trim() || "cliente"}`
    : "Cobro listo";

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        top: 0,
        backgroundColor: color.bg,
        padding: space[24],
        justifyContent: "center",
        gap: space[16],
      }}>
      <View
        accessibilityLabel={title}
        style={{
          width: 64,
          height: 64,
          borderRadius: radius.pill,
          backgroundColor: color.okSoft,
          alignItems: "center",
          justifyContent: "center",
        }}>
        <Text style={{ fontFamily: fontFamily.bold, fontSize: 32, color: color.ok }}>✓</Text>
      </View>
      <Text style={[typography.h2, { color: color.ok }]}>{title}</Text>
      <Text style={[typography.body, { color: color.muted }]}>{sale.folio}</Text>
      <Money cents={sale.total_cents} size="display" />
      {!isCredit && sale.change_cents > 0 ? (
        <Text
          accessibilityLabel={`Cambio ${formatCents(sale.change_cents)}`}
          style={[typography.display, typography.money, { color: color.ok }]}>
          {`Cambio ${formatCents(sale.change_cents)}`}
        </Text>
      ) : null}
      <ActionButton label="Nueva venta" onPress={onNewSale} />
    </View>
  );
}
