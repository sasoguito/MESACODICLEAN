import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, Switch, Text, View } from "react-native";

import { normalizeMxPhone } from "@/logic/money";
import {
  defaultWhatsAppPrefs,
  loadWhatsAppPrefs,
  saveWhatsAppPrefs,
  waMeUrl,
  type WhatsAppPrefs,
} from "@/logic/whatsappPrefs";
import { Toast } from "@/ui/Toast";
import { WizardProgress } from "@/ui/WizardProgress";
import { ActionButton, BackButton, Banner, Field, Screen, Title } from "@/ui/ui";
import { color, fontFamily, space, type as typography } from "@/ui/theme";

const TOTAL_STEPS = 3;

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

  function goBack() {
    if (step > 0) {
      setError("");
      setStep((current) => current - 1);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/cuenta");
  }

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
      <ScrollView
        contentContainerStyle={{
          padding: space[16],
          gap: space[12],
          maxWidth: 480,
          width: "100%",
          alignSelf: "center",
        }}
        keyboardShouldPersistTaps="handled">
        <BackButton onPress={goBack} fallback="/cuenta" />
        <Title>WhatsApp</Title>
        <WizardProgress step={step} total={TOTAL_STEPS} label={`Paso ${step + 1} de ${TOTAL_STEPS} · wa.me`} />
        <Banner text="Las preferencias son de este teléfono y hoy solo se guardan en el dispositivo." />
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}

        {step === 0 ? (
          <View style={{ gap: space[12] }}>
            <Banner text="Teléfono del dueño para abrir WhatsApp con avisos operativos." />
            <Field
              label="Teléfono del dueño"
              keyboardType="phone-pad"
              value={prefs.phone}
              onChangeText={(phone) => setPrefs((current) => ({ ...current, phone }))}
            />
            <ActionButton label="Continuar" onPress={() => void nextFromPhone()} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Omitir"
              onPress={() => void skip()}
              style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
              <Text style={[typography.label, { color: color.muted }]}>Omitir</Text>
            </Pressable>
          </View>
        ) : null}

        {step === 1 ? (
          <View style={{ gap: space[8] }}>
            <Banner text="Elige qué avisos quieres recibir en este teléfono." />
            {ALERTS.map((item) => {
              const on = Boolean(prefs[item.key]);
              return (
                <View
                  key={item.key}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    minHeight: 52,
                    paddingVertical: space[8],
                    borderBottomWidth: 1,
                    borderBottomColor: color.line,
                    gap: space[12],
                  }}>
                  <Text style={[typography.body, { flex: 1 }]}>{item.label}</Text>
                  <Switch
                    accessibilityLabel={item.label}
                    value={on}
                    onValueChange={(next) =>
                      setPrefs((current) => ({
                        ...current,
                        [item.key]: next,
                      }))
                    }
                    trackColor={{ false: color.line, true: color.okSoft }}
                    thumbColor={on ? color.ok : color.muted}
                  />
                </View>
              );
            })}
            <ActionButton label="Continuar" onPress={() => void nextFromAlerts()} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Omitir"
              onPress={() => void skip()}
              style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
              <Text style={[typography.label, { color: color.muted }]}>Omitir</Text>
            </Pressable>
          </View>
        ) : null}

        {step === 2 ? (
          <View style={{ gap: space[12] }}>
            <Banner text="Abre WhatsApp con un mensaje de prueba. Tú confirmas el envío." />
            {prefs.tested ? <Banner tone="ok" text="Abrí WhatsApp con la prueba" /> : null}
            {prefs.tested ? (
              <ActionButton label="Listo" onPress={() => router.replace("/cuenta")} />
            ) : (
              <ActionButton label="Enviarme una prueba" onPress={() => void sendTest()} />
            )}
            {!prefs.tested ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Omitir"
                onPress={() => void skip()}
                style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                <Text style={[typography.label, { color: color.muted }]}>Omitir</Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Enviar otra prueba"
                onPress={() => void sendTest()}
                style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                <Text style={[typography.label, { color: color.muted, fontFamily: fontFamily.semibold }]}>
                  Enviar otra prueba
                </Text>
              </Pressable>
            )}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
