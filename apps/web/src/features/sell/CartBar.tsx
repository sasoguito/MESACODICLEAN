import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { formatCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { font } from "@/ui/ui";

import type { CartLine } from "./saleFlowReducer";

export function CartBar({
  cart,
  count,
  total,
  onBump,
  children,
}: {
  cart: CartLine[];
  count: number;
  total: number;
  onBump: (productId: string, delta: number) => void;
  children?: ReactNode;
}) {
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: rules.paper,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        borderTopWidth: 1,
        borderColor: rules.line,
        padding: 16,
        gap: 8,
      }}>
      <View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: rules.line }} />
      {cart.map((line) => (
        <View key={line.product.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, fontFamily: font.medium, color: rules.ink }}>{line.product.name}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Quitar ${line.product.name}`}
            onPress={() => onBump(line.product.id, -1)}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: rules.soft,
              alignItems: "center",
              justifyContent: "center",
            }}>
            <Text style={{ fontFamily: font.bold, fontSize: 18 }}>−</Text>
          </Pressable>
          <Text style={{ fontFamily: font.semibold, minWidth: 20, textAlign: "center" }}>{line.quantity}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Sumar ${line.product.name}`}
            onPress={() => onBump(line.product.id, 1)}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: rules.soft,
              alignItems: "center",
              justifyContent: "center",
            }}>
            <Text style={{ fontFamily: font.bold, fontSize: 18 }}>+</Text>
          </Pressable>
        </View>
      ))}
      <Text style={{ fontFamily: font.medium, color: rules.muted }}>{count} productos</Text>
      <Text style={{ fontFamily: font.bold, fontSize: 36, color: rules.ink }}>{formatCents(total)}</Text>
      {children}
    </View>
  );
}
