import type { Href } from "expo-router";
import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TabBarItem } from "@/components/TabBarItem";
import { useTabBadges } from "@/components/useTabBadges";
import { useSession } from "@/auth/session";
import { tabsFor, type TabDef } from "@/logic/tabs";
import { color, size } from "@/ui/theme";

/**
 * Rutas del grupo (app) alcanzables por enlace suave.
 * Van dentro de TabList (expo-router solo registra triggers ahí) pero ocultas
 * para no alterar la barra fija de tabsFor.
 */
const SOFT_TABS: TabDef[] = [
  { name: "index", href: "/", label: "Inicio", icon: "home" },
  { name: "vender", href: "/vender", label: "Vender", icon: "cart" },
  { name: "productos", href: "/productos", label: "Productos", icon: "grid" },
  { name: "ventas", href: "/ventas", label: "Ventas", icon: "receipt" },
  { name: "cuenta", href: "/cuenta", label: "Cuenta", icon: "person" },
  { name: "empleados", href: "/empleados", label: "Empleados", icon: "people" },
  { name: "fiados", href: "/fiados", label: "Fiados", icon: "book" },
  { name: "inventario", href: "/inventario", label: "Inventario", icon: "cube" },
  { name: "mi-turno", href: "/mi-turno", label: "Mi Turno", icon: "time" },
];

export default function MesaTabs() {
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const badges = useTabBadges();
  const tabs = tabsFor(profile?.user.role ?? "owner", profile?.business.mode ?? "solo");
  const visibleNames = new Set(tabs.map((tab) => tab.name));
  const softTabs = SOFT_TABS.filter((tab) => !visibleNames.has(tab.name));
  const bottom = Math.max(insets.bottom, 0);

  return (
    <Tabs
      style={{
        flex: 1,
        width: "100%",
        maxWidth: 480,
        alignSelf: "center",
        backgroundColor: color.bg,
      }}>
      <TabSlot style={{ flex: 1 }} />
      <TabList asChild>
        <View
          accessibilityRole="tablist"
          style={{
            height: size.tabBar + bottom,
            paddingBottom: bottom,
            flexDirection: "row",
            backgroundColor: color.bg,
            borderTopWidth: 1,
            borderTopColor: color.line,
          }}>
          {tabs.map((tab) => {
            const badge =
              tab.name === "vender" ? badges.vender : tab.name === "ventas" ? badges.ventas : 0;
            return (
              <TabTrigger key={tab.name} name={tab.name} href={tab.href as Href} asChild>
                <TabBarItem label={tab.label} icon={tab.icon} badge={badge} />
              </TabTrigger>
            );
          })}
          {softTabs.map((tab) => (
            <TabTrigger
              key={`soft-${tab.name}`}
              name={tab.name}
              href={tab.href as Href}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{
                position: "absolute",
                width: 0,
                height: 0,
                opacity: 0,
                overflow: "hidden",
              }}
            />
          ))}
        </View>
      </TabList>
    </Tabs>
  );
}
