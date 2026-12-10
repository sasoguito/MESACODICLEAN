import { Text, View } from "react-native";

import type { SaleOut } from "@/api/types";
import { formatCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ActionButton, font } from "@/ui/ui";

export function SaleDone({ sale, onNewSale }: { sale: SaleOut; onNewSale: () => void }) {
  return (
    <View style={{ gap: 12, padding: 16 }}>
      <Text style={{ fontFamily: font.semibold, fontSize: 22, color: "#12A150" }}>Cobro listo</Text>
      <Text style={{ fontFamily: font.regular, fontSize: 16, color: rules.muted }}>{sale.folio}</Text>
      <Text style={{ fontFamily: font.semibold, fontSize: 28, color: rules.ink }}>
        {formatCents(sale.total_cents)}
      </Text>
      {sale.change_cents > 0 ? (
        <Text style={{ fontFamily: font.semibold, fontSize: 20, color: "#12A150" }}>
          Cambio {formatCents(sale.change_cents)}
        </Text>
      ) : null}
      <ActionButton label="Nueva venta" onPress={onNewSale} />
    </View>
  );
}
