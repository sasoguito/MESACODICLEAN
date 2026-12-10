import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import { Pressable, Text, View } from "react-native";

import { rules } from "@/logic/rules";
import { font } from "@/ui/ui";

const TABS = [
  { name: "index", href: "/", label: "Inicio" },
  { name: "vender", href: "/vender", label: "Vender" },
  { name: "productos", href: "/productos", label: "Productos" },
  { name: "ventas", href: "/ventas", label: "Ventas" },
  { name: "cuenta", href: "/cuenta", label: "Cuenta" },
] as const;

export default function AppTabs() {
  return (
    <Tabs style={{ flex: 1, width: "100%", maxWidth: 480, alignSelf: "center", backgroundColor: rules.canvas }}>
      <TabSlot style={{ flex: 1 }} />
      <TabList asChild>
        <View
          style={{
            height: 72,
            flexDirection: "row",
            backgroundColor: rules.paper,
            borderTopWidth: 1,
            borderTopColor: rules.line,
            paddingBottom: 8,
          }}>
          {TABS.map((tab) => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
              <Pressable accessibilityRole="button" style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: font.semibold, fontSize: 12, color: rules.ink }}>{tab.label}</Text>
              </Pressable>
            </TabTrigger>
          ))}
        </View>
      </TabList>
    </Tabs>
  );
}
