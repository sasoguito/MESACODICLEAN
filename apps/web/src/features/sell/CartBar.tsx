import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { CartLine } from "./saleFlowReducer";
import { formatCents } from "@/logic/money";
import { pluralize } from "@/logic/text";
import { ActionButton } from "@/ui/ui";
import { Money } from "@/ui/Money";
import { color, fontFamily, radius, shadow, space, type as typography } from "@/ui/theme";

export function CartBar({
  cart,
  count,
  total,
  collapsed,
  onOpenCheckout,
  onBump,
  children,
}: {
  cart: CartLine[];
  count: number;
  total: number;
  collapsed: boolean;
  onOpenCheckout: () => void;
  onBump: (productId: string, delta: number) => void;
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const padBottom = Math.max(insets.bottom, space[16]);

  const reviewLabel = `Revisar cobro · ${count} ${pluralize(count, "producto", "productos")} · ${formatCents(total)}`;

  if (collapsed) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={reviewLabel}
        onPress={onOpenCheckout}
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
          paddingHorizontal: space[16],
          paddingTop: space[12],
          paddingBottom: padBottom,
          flexDirection: "row",
          alignItems: "center",
          gap: space[12],
          ...shadow.sheet,
        }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.caption, { color: color.muted }]}>
            {count} {pluralize(count, "producto", "productos")}
          </Text>
          <Money cents={total} size="h2" />
        </View>
        <View style={{ minWidth: 168, maxWidth: 220 }}>
          <ActionButton label={reviewLabel} onPress={onOpenCheckout} />
        </View>
      </Pressable>
    );
  }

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
        paddingBottom: padBottom,
        gap: space[8],
        maxHeight: "88%",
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
        <View key={line.product.id} style={{ gap: space[4] }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}>
            <Text style={[{ flex: 1 }, typography.label]}>{line.product.name}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Quitar ${line.product.name}`}
              onPress={() => onBump(line.product.id, -1)}
              style={{
                minWidth: 44,
                minHeight: 44,
                width: 44,
                height: 44,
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
                minWidth: 24,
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
                minWidth: 44,
                minHeight: 44,
                width: 44,
                height: 44,
                borderRadius: radius.pill,
                backgroundColor: color.surface,
                alignItems: "center",
                justifyContent: "center",
              }}>
              <Text style={{ fontFamily: fontFamily.bold, fontSize: 18, color: color.ink }}>+</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: space[8] }}>
            {[5, 10].map((delta) => (
              <Pressable
                key={delta}
                accessibilityRole="button"
                accessibilityLabel={`Sumar ${delta} ${line.product.name}`}
                onPress={() => onBump(line.product.id, delta)}
                style={{
                  minHeight: 44,
                  paddingHorizontal: space[12],
                  borderRadius: radius.control,
                  backgroundColor: color.surface,
                  alignItems: "center",
                  justifyContent: "center",
                }}>
                <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>+{delta}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      {children}
    </View>
  );
}
