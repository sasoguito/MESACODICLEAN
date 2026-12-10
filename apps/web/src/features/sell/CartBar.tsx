import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { CartLine } from "./saleFlowReducer";
import { Money } from "@/ui/Money";
import { color, fontFamily, radius, shadow, space, type as typography } from "@/ui/theme";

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
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: color.bg,
        borderTopLeftRadius: radius.sheet,
        borderTopRightRadius: radius.sheet,
        borderTopWidth: 1,
        borderColor: color.line,
        padding: space[16],
        paddingBottom: Math.max(insets.bottom, space[16]),
        gap: space[8],
        ...shadow.sheet,
      }}>
      <View
        style={{
          alignSelf: "center",
          width: 36,
          height: 4,
          borderRadius: 2,
          backgroundColor: color.line,
        }}
      />
      {cart.map((line) => (
        <View key={line.product.id} style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}>
          <Text style={[{ flex: 1 }, typography.label]}>{line.product.name}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Quitar ${line.product.name}`}
            onPress={() => onBump(line.product.id, -1)}
            style={{
              width: 36,
              height: 36,
              borderRadius: radius.pill,
              backgroundColor: color.surface,
              alignItems: "center",
              justifyContent: "center",
            }}>
            <Text style={{ fontFamily: fontFamily.bold, fontSize: 18, color: color.ink }}>−</Text>
          </Pressable>
          <Text
            style={{
              fontFamily: fontFamily.semibold,
              minWidth: 20,
              textAlign: "center",
              color: color.ink,
            }}>
            {line.quantity}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Sumar ${line.product.name}`}
            onPress={() => onBump(line.product.id, 1)}
            style={{
              width: 36,
              height: 36,
              borderRadius: radius.pill,
              backgroundColor: color.surface,
              alignItems: "center",
              justifyContent: "center",
            }}>
            <Text style={{ fontFamily: fontFamily.bold, fontSize: 18, color: color.ink }}>+</Text>
          </Pressable>
        </View>
      ))}
      <Text style={[typography.caption, { color: color.muted }]}>{count} productos</Text>
      <Money cents={total} size="display" accessibilityLabel={`Total ${total}`} />
      {children}
    </View>
  );
}
