import { Platform } from "react-native";

/**
 * Preferencias de avisos **de este teléfono**.
 * Hoy solo viven en almacenamiento local; el servidor no las consume.
 */
export type WhatsAppPrefs = {
  phone: string;
  daily_report: boolean;
  codi_reconciled: boolean;
  codi_not_received: boolean;
  product_sold_out: boolean;
  employee_no_go: boolean;
  /** true si el dueño abrió wa.me con la prueba (no implica “enviado”). */
  tested: boolean;
};

const KEY = "mesa.whatsapp.prefs";

export const defaultWhatsAppPrefs = (): WhatsAppPrefs => ({
  phone: "",
  daily_report: true,
  codi_reconciled: true,
  codi_not_received: true,
  product_sold_out: true,
  employee_no_go: true,
  tested: false,
});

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

async function writeRaw(value: string) {
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    localStorage.setItem(KEY, value);
    return;
  }
  const SecureStore = await import("expo-secure-store");
  await SecureStore.setItemAsync(KEY, value);
}

export async function loadWhatsAppPrefs(): Promise<WhatsAppPrefs> {
  const raw = await readRaw();
  if (!raw) return defaultWhatsAppPrefs();
  try {
    return { ...defaultWhatsAppPrefs(), ...(JSON.parse(raw) as Partial<WhatsAppPrefs>) };
  } catch {
    return defaultWhatsAppPrefs();
  }
}

export async function hasWhatsAppPrefs(): Promise<boolean> {
  return Boolean(await readRaw());
}

export async function saveWhatsAppPrefs(prefs: WhatsAppPrefs) {
  await writeRaw(JSON.stringify(prefs));
}

export function waMeUrl(phone10: string, text: string) {
  const digits = phone10.replace(/\D/g, "");
  const e164 = digits.length === 10 ? `52${digits}` : digits;
  return `https://wa.me/${e164}?text=${encodeURIComponent(text)}`;
}

/** Texto honesto para UI cuando `tested` es true. */
export const WHATSAPP_TESTED_LABEL = "Prueba abierta en WhatsApp; tú confirmas y envías manualmente.";
