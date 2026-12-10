import { AppState, type AppStateStatus, type NativeEventSubscription } from "react-native";

import { mesa, setApiSuccessListener } from "@/api/client";
import type { SaleCreateRequest } from "@/api/types";
import {
  applySyncBatch,
  canEnqueueOffline,
  chunkPending,
  enqueuePending,
  type OfflineQueueSnapshot,
} from "@/features/sell/offlineQueue";
import { loadOfflineQueue, saveOfflineQueue } from "@/features/sell/offlineStore";

type Listener = (snapshot: OfflineQueueSnapshot) => void;

let businessId: string | null = null;
let syncing = false;
let netUnsubscribe: (() => void) | null = null;
let appSub: NativeEventSubscription | null = null;
const listeners = new Set<Listener>();

function emit(snapshot: OfflineQueueSnapshot) {
  listeners.forEach((listener) => listener(snapshot));
}

export function subscribeOfflineQueue(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function refreshOfflineQueue(): Promise<OfflineQueueSnapshot | null> {
  if (!businessId) return null;
  const snapshot = await loadOfflineQueue(businessId);
  emit(snapshot);
  return snapshot;
}

export async function persistAndEmit(snapshot: OfflineQueueSnapshot) {
  if (!businessId) return;
  await saveOfflineQueue(businessId, snapshot);
  emit(snapshot);
}

/** Sincroniza pending en lotes de 50. */
export async function syncOfflineQueue(): Promise<OfflineQueueSnapshot | null> {
  if (!businessId || syncing) {
    return businessId ? loadOfflineQueue(businessId) : null;
  }
  syncing = true;
  try {
    let snapshot = await loadOfflineQueue(businessId);
    if (snapshot.pending.length === 0) {
      emit(snapshot);
      return snapshot;
    }
    const batches = chunkPending(snapshot.pending);
    for (const batch of batches) {
      if (batch.length === 0) continue;
      let results;
      try {
        const response = await mesa.syncSales(batch);
        results = response.results;
      } catch (error) {
        emit(snapshot);
        throw error;
      }
      snapshot = applySyncBatch(
        snapshot.pending,
        batch,
        results,
        new Date().toISOString(),
        snapshot.failed,
      );
      await saveOfflineQueue(businessId, snapshot);
      emit(snapshot);
    }
    return snapshot;
  } finally {
    syncing = false;
  }
}

export async function enqueueOfflineSaleForBusiness(
  id: string,
  sale: SaleCreateRequest,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const snapshot = await loadOfflineQueue(id);
  const gate = canEnqueueOffline(snapshot.pending.length);
  if (!gate.ok) return gate;
  const next = enqueuePending(snapshot, sale);
  if (!next.ok) return next;
  await saveOfflineQueue(id, next.snapshot);
  if (businessId === id) emit(next.snapshot);
  return { ok: true };
}

function onAppState(next: AppStateStatus) {
  if (next === "active") void syncOfflineQueue().catch(() => undefined);
}

export function startOfflineSync(nextBusinessId: string) {
  businessId = nextBusinessId;
  void refreshOfflineQueue();
  void syncOfflineQueue().catch(() => undefined);

  setApiSuccessListener(() => {
    void syncOfflineQueue().catch(() => undefined);
  });

  if (!appSub) {
    appSub = AppState.addEventListener("change", onAppState);
  }

  if (!netUnsubscribe) {
    void import("@react-native-community/netinfo").then((NetInfo) => {
      netUnsubscribe = NetInfo.default.addEventListener((state) => {
        if (state.isConnected && state.isInternetReachable !== false) {
          void syncOfflineQueue().catch(() => undefined);
        }
      });
    });
  }
}

export function stopOfflineSync() {
  businessId = null;
  setApiSuccessListener(null);
  appSub?.remove();
  appSub = null;
  netUnsubscribe?.();
  netUnsubscribe = null;
}
