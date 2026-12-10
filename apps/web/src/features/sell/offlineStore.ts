import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

import type { SaleCreateRequest } from "@/api/types";
import {
  emptyOfflineQueue,
  storageKeyForBusiness,
  type OfflineQueueSnapshot,
} from "@/features/sell/offlineQueue";

async function readRaw(key: string): Promise<string | null> {
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    return localStorage.getItem(key);
  }
  return AsyncStorage.getItem(key);
}

async function writeRaw(key: string, value: string | null) {
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return;
  }
  if (value === null) await AsyncStorage.removeItem(key);
  else await AsyncStorage.setItem(key, value);
}

function parseSnapshot(raw: string | null): OfflineQueueSnapshot {
  if (!raw) return emptyOfflineQueue();
  try {
    const parsed = JSON.parse(raw) as OfflineQueueSnapshot | SaleCreateRequest[];
    if (Array.isArray(parsed)) {
      return { pending: parsed, failed: [] };
    }
    return {
      pending: Array.isArray(parsed.pending) ? parsed.pending : [],
      failed: Array.isArray(parsed.failed) ? parsed.failed : [],
    };
  } catch {
    return emptyOfflineQueue();
  }
}

export async function loadOfflineQueue(businessId: string): Promise<OfflineQueueSnapshot> {
  const key = storageKeyForBusiness(businessId);
  let raw = await readRaw(key);
  if (!raw) {
    const legacy = await readRaw("mesa.offline.sales");
    if (legacy) {
      const migrated = parseSnapshot(legacy);
      await saveOfflineQueue(businessId, migrated);
      await writeRaw("mesa.offline.sales", null);
      return migrated;
    }
  }
  return parseSnapshot(raw);
}

export async function saveOfflineQueue(businessId: string, snapshot: OfflineQueueSnapshot) {
  const key = storageKeyForBusiness(businessId);
  if (snapshot.pending.length === 0 && snapshot.failed.length === 0) {
    await writeRaw(key, null);
    return;
  }
  await writeRaw(key, JSON.stringify(snapshot));
}
