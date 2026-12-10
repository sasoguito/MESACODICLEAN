import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import type { BusinessOut, EmployeeOut, UserOut } from "@/api/types";

const TOKEN_KEY = "mesa.tokens";
const ACTIVE_PROFILE_KEY = "mesa.profile.active";

export type StoredTokens = { accessToken: string; refreshToken: string };

export type CachedProfile = {
  user: UserOut;
  business: BusinessOut;
  employee: EmployeeOut | null;
};

function profileKey(userId: string) {
  return `mesa.profile.${userId}`;
}

async function kvGet(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(key);
  }
  return AsyncStorage.getItem(key);
}

async function kvSet(key: string, value: string) {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
    return;
  }
  await AsyncStorage.setItem(key, value);
}

async function kvRemove(key: string) {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.removeItem(key);
    return;
  }
  await AsyncStorage.removeItem(key);
}

export async function saveTokens(tokens: StoredTokens) {
  const raw = JSON.stringify(tokens);
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.setItem(TOKEN_KEY, raw);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, raw);
}

export async function loadTokens(): Promise<StoredTokens | null> {
  const raw =
    Platform.OS === "web"
      ? typeof localStorage === "undefined"
        ? null
        : localStorage.getItem(TOKEN_KEY)
      : await SecureStore.getItemAsync(TOKEN_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredTokens;
    if (!parsed.accessToken || !parsed.refreshToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function clearTokens() {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.removeItem(TOKEN_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

/** Guarda el perfil sin `business.photo_url` (puede pesar ~200 KB). */
export async function saveProfileCache(profile: CachedProfile) {
  const slim: CachedProfile = {
    user: profile.user,
    employee: profile.employee,
    business: { ...profile.business, photo_url: null },
  };
  await kvSet(profileKey(profile.user.id), JSON.stringify(slim));
  await kvSet(ACTIVE_PROFILE_KEY, profile.user.id);
}

export async function loadProfileCache(userId?: string): Promise<CachedProfile | null> {
  const id = userId ?? (await kvGet(ACTIVE_PROFILE_KEY));
  if (!id) return null;
  const raw = await kvGet(profileKey(id));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CachedProfile;
    if (!parsed?.user?.id || !parsed.business) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function clearProfileCache() {
  const id = await kvGet(ACTIVE_PROFILE_KEY);
  if (id) await kvRemove(profileKey(id));
  await kvRemove(ACTIVE_PROFILE_KEY);
}
