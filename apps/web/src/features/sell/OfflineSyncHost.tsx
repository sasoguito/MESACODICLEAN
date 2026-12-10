import { useEffect } from "react";

import { useSession } from "@/auth/session";
import { startOfflineSync, stopOfflineSync } from "@/features/sell/offlineSync";

/** Arranca NetInfo / AppState / success-hook de la cola offline con el business_id actual. */
export function OfflineSyncHost() {
  const { profile } = useSession();
  const businessId = profile?.business.id ?? null;

  useEffect(() => {
    if (!businessId) {
      stopOfflineSync();
      return;
    }
    startOfflineSync(businessId);
    return () => stopOfflineSync();
  }, [businessId]);

  return null;
}
