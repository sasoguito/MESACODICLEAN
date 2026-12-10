import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";

import { normalizeMxPhone } from "@/logic/money";
import { rules } from "@/logic/rules";
import {
  defaultWhatsAppPrefs,
  loadWhatsAppPrefs,
  saveWhatsAppPrefs,
  waMeUrl,
  type WhatsAppPrefs,
} from "@/logic/whatsappPrefs";
import { ActionButton, BackButton, Banner, Field, Screen, Title, font } from "@/ui/ui";

const ALERTS: { key: keyof WhatsAppPrefs; label: string }[] = [
  { key: "daily_report", label: "Reporte diario en este teléfono" },
  { key: "codi_reconciled", label: "CoDi conciliado en este teléfono" },
  { key: "codi_not_received", label: "CoDi no recibido en este teléfono" },
  { key: "product_sold_out", label: "Producto agotado en este teléfono" },
  { key: "employee_no_go", label: "Falta de asistencia en este teléfono" },
];

export default function WhatsAppWizardScreen() {
  const [step, setStep] = useState(0);
  const [prefs, setPrefs] = useState<WhatsAppPrefs>(defaultWhatsAppPrefs());
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    let alive = true;
    void loadWhatsAppPrefs()
      .then((local) => {
        if (alive) setPrefs(local);
      })
      .catch(() => {
        if (alive) setError("No se pudieron leer las preferencias locales.");
      });
    return () => {
      alive = false;
    };
  }, []);

  useFocusEffect(load);

  async function skip() {
    await saveWhatsAppPrefs(prefs);
    router.replace("/cuenta");
  }

  async function nextFromPhone() {
    const normalized = normalizeMxPhone(prefs.phone);
    if (!normalized) return setError("El teléfono del dueño debe tener 10 dígitos.");
    setError("");
    const next = { ...prefs, phone: prefs.phone.replace(/\D/g, "").slice(-10) };
    setPrefs(next);
    await saveWhatsAppPrefs(next);
    setStep(1);
  }

  async function nextFromAlerts() {
    await saveWhatsAppPrefs(prefs);
    setError("");
    setNotice("");
    setStep(2);
  }

  async function sendTest() {
    const digits = prefs.phone.replace(/\D/g, "").slice(-10);
    if (digits.length !== 10) return setError("Falta el teléfono del dueño.");
    setError("");
    const enabled = ALERTS.filter((item) => prefs[item.key]).map((item) => item.label);
    const message = [
      "Prueba MESA",
      "Estos avisos son de este teléfono (guardados en el dispositivo; el servidor aún no los usa).",
      `Avisos: ${enabled.join(", ") || "ninguno"}.`,
      "MESA no envía spam de ventas.",
    ].join("\n");
    await Linking.openURL(waMeUrl(digits, message));
    const next = { ...prefs, tested: true };
    setPrefs(next);
    await saveWhatsAppPrefs(next);
    setNotice("Abrí WhatsApp con la prueba");
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, maxWidth: 480, width: "100%", alignSelf: "center" }}>
        <BackButton fallback="/cuenta" />
        <Title>WhatsApp</Title>
        <Text style={{ fontFamily: font.medium, color: rules.muted }}>Paso {step + 1} de 3 · Opción A (wa.me)</Text>
        <Banner text="Las preferencias son de este teléfono y hoy solo se guardan en el dispositivo." />
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Banner tone="ok" text={notice} /> : null}

        {step === 0 ? (
          <View style={{ gap: 10 }}>
            <Banner text="Teléfono del dueño para abrir WhatsApp con avisos operativos." />
            <Field
              label="Teléfono del dueño"
              keyboardType="phone-pad"
              value={prefs.phone}
              onChangeText={(phone) => setPrefs((current) => ({ ...current, phone }))}
            />
            <ActionButton label="Continuar" onPress={() => void nextFromPhone()} />
            <ActionButton tone="outline" label="Omitir" onPress={() => void skip()} />
          </View>
        ) : null}

        {step === 1 ? (
          <View style={{ gap: 10 }}>
            <Banner text="Elige qué avisos quieres recibir en este teléfono." />
            {ALERTS.map((item) => (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                onPress={() =>
                  setPrefs((current) => ({
                    ...current,
                    [item.key]: !current[item.key],
                  }))
                }
                style={{
                  minHeight: 52,
                  borderRadius: rules.radius,
                  paddingHorizontal: 14,
                  justifyContent: "center",
                  backgroundColor: prefs[item.key] ? rules.ink : rules.paper,
                  borderWidth: 1,
                  borderColor: rules.line,
                }}>
                <Text style={{ fontFamily: font.semibold, color: prefs[item.key] ? rules.paper : rules.ink }}>
                  {prefs[item.key] ? "Activado · " : "Apagado · "}
                  {item.label}
                </Text>
              </Pressable>
            ))}
            <ActionButton label="Continuar" onPress={() => void nextFromAlerts()} />
            <ActionButton tone="outline" label="Omitir" onPress={() => void skip()} />
          </View>
        ) : null}

        {step === 2 ? (
          <View style={{ gap: 10 }}>
            <Banner text="Abre WhatsApp con un mensaje de prueba. Tú confirmas el envío." />
            {prefs.tested ? <Banner tone="ok" text="Abrí WhatsApp con la prueba" /> : null}
            <ActionButton label="Enviarme una prueba" onPress={() => void sendTest()} />
            <ActionButton tone="outline" label="Listo" onPress={() => router.replace("/cuenta")} />
            <ActionButton tone="outline" label="Omitir" onPress={() => void skip()} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
