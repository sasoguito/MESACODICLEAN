import { NativeTabs } from "expo-router/native-tabs";

import { useSession } from "@/auth/session";
import { rules } from "@/logic/rules";
import { tabsFor } from "@/logic/tabs";

export default function AppTabs() {
  const { profile } = useSession();
  const tabs = tabsFor(profile?.user.role ?? "owner", profile?.business.mode ?? "solo");

  return (
    <NativeTabs backgroundColor={rules.paper} indicatorColor={rules.soft} labelStyle={{ selected: { color: rules.ink } }}>
      {tabs.map((tab) => (
        <NativeTabs.Trigger key={tab.name} name={tab.name}>
          <NativeTabs.Trigger.Label>{tab.label}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={tab.sf as "house.fill"} />
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
