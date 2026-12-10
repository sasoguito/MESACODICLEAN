import { Platform } from "react-native";

import type { SaleCreateRequest } from "@/api/types";

const KEY = "mesa.offline.sales";

async function readRaw(): Promise<string | null> {
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    return localStorage.getItem(KEY);
  }
  try {
    const SecureStore = await import("expo-secure-store");
    return SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

async function writeRaw(value: string | null) {
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    if (value === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, value);
    return;
  }
  const SecureStore = await import("expo-secure-store");
  if (value === null) await SecureStore.deleteItemAsync(KEY);
  else await SecureStore.setItemAsync(KEY, value);
}

export async function loadOfflineSales(): Promise<SaleCreateRequest[]> {
  const raw = await readRaw();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as SaleCreateRequest[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function enqueueOfflineSale(sale: SaleCreateRequest) {
  const current = await loadOfflineSales();
  current.push(sale);
  await writeRaw(JSON.stringify(current.slice(-50)));
}

export async function replaceOfflineSales(sales: SaleCreateRequest[]) {
  if (sales.length === 0) await writeRaw(null);
  else await writeRaw(JSON.stringify(sales.slice(-50)));
}
