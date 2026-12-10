import { Text, View } from "react-native";

import type { SaleOut } from "@/api/types";
import { formatCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ActionButton, Banner, font } from "@/ui/ui";

export function SaleDone({ sale, onNewSale }: { sale: SaleOut; onNewSale: () => void }) {
  return (
    <View style={{ gap: 10, padding: 16 }}>
      <Banner
        tone="ok"
        text={`${sale.folio} · ${formatCents(sale.total_cents)} · ${sale.payment_method}`}
      />
      <Text style={{ fontFamily: font.semibold, fontSize: 18, color: rules.ink }}>
        Cambio {formatCents(sale.change_cents)}
      </Text>
      <ActionButton label="Nueva venta" onPress={onNewSale} />
    </View>
  );
}
