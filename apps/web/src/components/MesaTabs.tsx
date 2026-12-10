import type { Href } from "expo-router";
import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TabBarItem } from "@/components/TabBarItem";
import { useTabBadges } from "@/components/useTabBadges";
import { useSession } from "@/auth/session";
import { tabsFor } from "@/logic/tabs";
import { color, size } from "@/ui/theme";

export default function MesaTabs() {
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const badges = useTabBadges();
  const tabs = tabsFor(profile?.user.role ?? "owner", profile?.business.mode ?? "solo");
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
        </View>
      </TabList>
    </Tabs>
  );
}
