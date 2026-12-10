import { useEffect, useState } from "react";

import { mesa } from "@/api/client";
import { useSession } from "@/auth/session";
import { queueTotals } from "@/features/sell/offlineQueue";
import { subscribeOfflineQueue } from "@/features/sell/offlineSync";

/** Insignias de pestaña: Vender = cola offline; Ventas = por conciliar. */
export function useTabBadges(): { vender: number; ventas: number } {
  const { profile } = useSession();
  const [vender, setVender] = useState(0);
  const [ventas, setVentas] = useState(0);

  useEffect(() => {
    return subscribeOfflineQueue((snapshot) => {
      setVender(queueTotals(snapshot).total);
    });
  }, []);

  useEffect(() => {
    if (!profile) return;
    let alive = true;
    const load = () => {
      void mesa
        .report()
        .then((summary) => {
          if (!alive) return;
          setVentas(summary.sales.por_conciliar_count ?? 0);
        })
        .catch(() => {
          /* keep last known */
        });
    };
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [profile]);

  if (!profile) return { vender: 0, ventas: 0 };
  return { vender, ventas };
}
