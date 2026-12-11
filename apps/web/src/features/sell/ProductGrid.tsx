import { Image } from "expo-image";
import { Pressable, Text, View } from "react-native";

import type { ProductOut } from "@/api/types";
import { avatarTone } from "@/logic/avatarTone";
import { initialOf } from "@/logic/guide";
import { STOCK_LOW_THRESHOLD } from "@/logic/stockAlertFilter";
import { Money } from "@/ui/Money";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

export function ProductGrid({
  products,
  tileWidth,
  quantities,
  stockByProduct,
  stockStale,
  onAdd,
  onEditQuantity,
}: {
  products: ProductOut[];
  tileWidth: number;
  quantities: Record<string, number>;
  stockByProduct?: Record<string, number>;
  stockStale?: boolean;
  onAdd: (product: ProductOut) => void;
  onEditQuantity: (product: ProductOut) => void;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[12] }}>
      {products.map((product) => {
        const qty = quantities[product.id] ?? 0;
        const soldOut = !product.is_available;
        const stock = stockByProduct?.[product.id];
        const noStock = !stockStale && stock !== undefined && stock <= 0;
        const showStock = !stockStale && stock !== undefined && stock > 0;
        const lowStock = showStock && stock <= STOCK_LOW_THRESHOLD;
        const blocked = soldOut || noStock;
        const tone = avatarTone(product.name);
        return (
          <Pressable
            key={product.id}
            accessibilityRole="button"
            accessibilityLabel={
              soldOut
                ? `${product.name} agotado`
                : noStock
                  ? `${product.name} sin inventario`
                  : `Agregar ${product.name}`
            }
            disabled={blocked}
            onPress={() => onAdd(product)}
            onLongPress={() => {
              if (!blocked) onEditQuantity(product);
            }}
            delayLongPress={350}
            style={{
              width: tileWidth,
              backgroundColor: color.bg,
              borderRadius: radius.card,
              borderWidth: 1,
              borderColor: color.line,
              overflow: "hidden",
              opacity: blocked ? 0.55 : 1,
            }}>
            <View
              style={{
                height: 112,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: blocked ? color.surface : tone,
              }}>
              {product.photo_url ? (
                <Image
                  source={{ uri: product.photo_url }}
                  style={{ width: "100%", height: "100%" }}
                  contentFit="cover"
                  accessibilityLabel={`Foto de ${product.name}`}
                />
              ) : (
                <Text style={{ fontFamily: fontFamily.bold, fontSize: 36, color: color.ink }}>
                  {initialOf(product.name)}
                </Text>
              )}
              {qty > 0 ? (
                <View
                  accessibilityLabel={`Cantidad ${qty}`}
                  style={{
                    position: "absolute",
                    top: space[8],
                    right: space[8],
                    minWidth: 24,
                    height: 24,
                    paddingHorizontal: 6,
                    borderRadius: radius.pill,
                    backgroundColor: color.ink,
                    alignItems: "center",
                    justifyContent: "center",
                  }}>
                  <Text style={{ color: color.bg, fontFamily: fontFamily.semibold, fontSize: 12 }}>{qty}</Text>
                </View>
              ) : null}
              {soldOut || noStock ? (
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: "rgba(15,17,21,0.55)",
                    paddingVertical: 4,
                    alignItems: "center",
                  }}>
                  <Text style={[typography.caption, { color: color.bg }]}>
                    {soldOut ? "Agotado" : "Sin inventario"}
                  </Text>
                </View>
              ) : null}
            </View>
            <View style={{ padding: space[12], gap: 2, minHeight: 64 }}>
              <Text numberOfLines={2} style={[typography.label, { fontFamily: fontFamily.semibold }]}>
                {product.name}
              </Text>
              <Money cents={product.price_cents} size="caption" tone="muted" />
              {showStock ? (
                <Text style={[typography.label, { color: lowStock ? color.warn : color.muted }]}>
                  Quedan {stock}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
