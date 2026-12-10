import type { Href } from "expo-router";
import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import { Pressable, Text, View } from "react-native";

import { useSession } from "@/auth/session";
import { rules } from "@/logic/rules";
import { tabsFor } from "@/logic/tabs";
import { font } from "@/ui/ui";

export default function AppTabs() {
  const { profile } = useSession();
  const tabs = tabsFor(profile?.user.role ?? "owner", profile?.business.mode ?? "solo");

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
          {tabs.map((tab) => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href as Href} asChild>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tab.label}
                style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: font.semibold, fontSize: 11, color: rules.ink, textAlign: "center" }}>
                  {tab.label}
                </Text>
              </Pressable>
            </TabTrigger>
          ))}
        </View>
      </TabList>
    </Tabs>
  );
}
