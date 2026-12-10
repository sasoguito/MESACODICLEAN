import { Pressable, Text, View } from "react-native";

import type { ProductOut } from "@/api/types";
import { formatCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { Avatar, font } from "@/ui/ui";

export function ProductGrid({
  products,
  tileWidth,
  onAdd,
}: {
  products: ProductOut[];
  tileWidth: number;
  onAdd: (product: ProductOut) => void;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {products.map((product) => (
        <Pressable
          key={product.id}
          accessibilityRole="button"
          accessibilityLabel={`Agregar ${product.name}`}
          onPress={() => onAdd(product)}
          style={{
            width: tileWidth,
            backgroundColor: rules.paper,
            borderRadius: rules.radius,
            borderWidth: 1,
            borderColor: rules.line,
            overflow: "hidden",
          }}>
          <View style={{ height: 112, alignItems: "center", justifyContent: "center", backgroundColor: rules.soft }}>
            <Avatar
              name={product.name}
              photoUrl={product.photo_url}
              size={64}
              recyclingKey={`product-${product.id}`}
            />
          </View>
          <View style={{ padding: 12, gap: 2 }}>
            <Text style={{ fontFamily: font.semibold, fontSize: 16, color: rules.ink }}>{product.name}</Text>
            <Text style={{ fontFamily: font.medium, color: rules.muted }}>{formatCents(product.price_cents)}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}
