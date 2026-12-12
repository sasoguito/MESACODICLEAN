import { Text, View } from "react-native";

import type { PaymentIntentOut } from "@/api/types";
import { formatCents } from "@/logic/money";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

const MX = "America/Mexico_City";

function formatPaidAtLocal(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("es-MX", {
      timeZone: MX,
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

function paymentReference(intent: PaymentIntentOut): string {
  return intent.tracking_key || intent.provider_transaction_id || intent.id;
}

/** Tarjeta clara cuando el cobro CoDi (venta o prueba) ya está pagado. */
export function PagoConfirmadoCard({
  intent,
  footnote,
}: {
  intent: PaymentIntentOut;
  footnote?: string;
}) {
  const reference = paymentReference(intent);
  return (
    <View
      accessibilityLabel="Pago confirmado"
      style={{
        width: "100%",
        gap: space[8],
        padding: space[16],
        borderRadius: radius.card,
        backgroundColor: color.okSoft,
        borderWidth: 1,
        borderColor: color.okSoft,
        alignItems: "center",
      }}>
      <Text style={[typography.h2, { color: color.ok, fontFamily: fontFamily.semibold, textAlign: "center" }]}>
        Pago confirmado ✓
      </Text>
      <Text style={[typography.label, { color: color.ink }]}>{formatCents(intent.amount_cents)}</Text>
      <Text style={[typography.caption, { color: color.muted }]}>
        {formatPaidAtLocal(intent.paid_at)}
      </Text>
      <Text selectable style={[typography.caption, { color: color.muted, textAlign: "center" }]}>
        Ref. {reference}
      </Text>
      {footnote ? (
        <Text style={[typography.caption, { color: color.muted, textAlign: "center" }]}>{footnote}</Text>
      ) : null}
    </View>
  );
}
