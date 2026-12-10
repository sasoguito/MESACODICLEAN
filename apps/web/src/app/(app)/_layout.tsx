import { Redirect } from "expo-router";

import { useSession } from "@/auth/session";
import AppTabs from "@/components/app-tabs";

export default function AppLayout() {
  const { ready, profile } = useSession();
  if (!ready) return null;
  if (!profile) return <Redirect href="/login" />;
  return <AppTabs />;
}
