import { Pressable, Text, View } from "react-native";

import type { ProductOut } from "@/api/types";
import { ActionButton } from "@/ui/ui";
import { Sheet } from "@/ui/Sheet";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

export function QtyEditor({
  product,
  quantity,
  visible,
  onChange,
  onClose,
}: {
  product: ProductOut | null;
  quantity: number;
  visible: boolean;
  onChange: (next: number) => void;
  onClose: () => void;
}) {
  if (!product) return null;
  return (
    <Sheet visible={visible} onClose={onClose} title={product.name} accessibilityLabel={`Cantidad ${product.name}`}>
      <Text style={[typography.body, { color: color.muted }]}>Mantén la cantidad del carrito</Text>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[20] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Quitar ${product.name}`}
          onPress={() => onChange(Math.max(0, quantity - 1))}
          style={{
            width: 48,
            height: 48,
            borderRadius: radius.pill,
            backgroundColor: color.surface,
            alignItems: "center",
            justifyContent: "center",
          }}>
          <Text style={{ fontFamily: fontFamily.bold, fontSize: 24 }}>−</Text>
        </Pressable>
        <Text style={[typography.display, { minWidth: 48, textAlign: "center" }]}>{quantity}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sumar ${product.name}`}
          onPress={() => onChange(quantity + 1)}
          style={{
            width: 48,
            height: 48,
            borderRadius: radius.pill,
            backgroundColor: color.surface,
            alignItems: "center",
            justifyContent: "center",
          }}>
          <Text style={{ fontFamily: fontFamily.bold, fontSize: 24 }}>+</Text>
        </Pressable>
      </View>
      <ActionButton label="Listo" onPress={onClose} />
    </Sheet>
  );
}
