import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";

import type { TabIcon } from "@/logic/tabs";

type IonName = ComponentProps<typeof Ionicons>["name"];

const ICON_MAP: Record<TabIcon, { outline: IonName; filled: IonName }> = {
  home: { outline: "home-outline", filled: "home" },
  cart: { outline: "cart-outline", filled: "cart" },
  grid: { outline: "grid-outline", filled: "grid" },
  receipt: { outline: "receipt-outline", filled: "receipt" },
  person: { outline: "person-outline", filled: "person" },
  people: { outline: "people-outline", filled: "people" },
  stats: { outline: "stats-chart-outline", filled: "stats-chart" },
  book: { outline: "book-outline", filled: "book" },
  cube: { outline: "cube-outline", filled: "cube" },
  time: { outline: "time-outline", filled: "time" },
};

export function TabGlyph({
  icon,
  focused,
  color,
  size = 22,
}: {
  icon: TabIcon;
  focused: boolean;
  color: string;
  size?: number;
}) {
  const names = ICON_MAP[icon];
  return <Ionicons name={focused ? names.filled : names.outline} size={size} color={color} />;
}
