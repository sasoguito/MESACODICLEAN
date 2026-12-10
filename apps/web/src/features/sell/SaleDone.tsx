import { Text, View } from "react-native";

import type { SaleOut } from "@/api/types";
import { ActionButton } from "@/ui/ui";
import { Money } from "@/ui/Money";
import { color, space, type as typography } from "@/ui/theme";

export function SaleDone({ sale, onNewSale }: { sale: SaleOut; onNewSale: () => void }) {
  return (
    <View style={{ gap: space[12], padding: space[16] }}>
      <Text style={[typography.h2, { color: color.ok }]} accessibilityLabel="Cobro listo">
        Cobro listo
      </Text>
      <Text style={[typography.body, { color: color.muted }]}>{sale.folio}</Text>
      <Money cents={sale.total_cents} size="display" />
      {sale.change_cents > 0 ? (
        <View style={{ gap: space[4] }}>
          <Text style={[typography.caption, { color: color.ok }]}>Cambio</Text>
          <Money cents={sale.change_cents} size="display" tone="ok" accessibilityLabel={`Cambio ${sale.change_cents}`} />
        </View>
      ) : null}
      <ActionButton label="Nueva venta" onPress={onNewSale} />
    </View>
  );
}
