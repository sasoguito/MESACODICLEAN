import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, Switch, Text, View } from "react-native";

import { normalizeMxPhone } from "@/logic/money";
import {
  defaultWhatsAppPrefs,
  hasWhatsAppPrefs,
  loadWhatsAppPrefs,
  saveWhatsAppPrefs,
  waMeUrl,
  type WhatsAppPrefs,
} from "@/logic/whatsappPrefs";
import { WizardProgress } from "@/ui/WizardProgress";
import { ActionButton, BackButton, Banner, Field, Screen, Title } from "@/ui/ui";
import { color, fontFamily, space, type as typography } from "@/ui/theme";

const TOTAL_STEPS = 3;

const ALERTS: { key: keyof WhatsAppPrefs; label: string }[] = [
  { key: "daily_report", label: "Próximamente: reporte diario" },
  { key: "codi_reconciled", label: "Próximamente: CoDi conciliado" },
  { key: "codi_not_received", label: "Próximamente: CoDi no recibido" },
  { key: "product_sold_out", label: "Próximamente: producto agotado" },
  { key: "employee_no_go", label: "Próximamente: falta de asistencia" },
];

export default function WhatsAppWizardScreen() {
  const [step, setStep] = useState(0);
  const [prefs, setPrefs] = useState<WhatsAppPrefs>(defaultWhatsAppPrefs());
  const [error, setError] = useState("");
  const [prefsSaved, setPrefsSaved] = useState(false);
  const [skipSaved, setSkipSaved] = useState(false);
  const phoneEdited = useRef(false);

  const load = useCallback(() => {
    let alive = true;
    void Promise.all([loadWhatsAppPrefs(), hasWhatsAppPrefs()])
      .then(([local, saved]) => {
        if (alive) {
          setPrefs((current) => ({
            ...local,
            phone: phoneEdited.current ? current.phone : local.phone,
          }));
          setPrefsSaved(saved);
        }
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
    setPrefsSaved(true);
    setSkipSaved(true);
  }

  async function nextFromPhone() {
    const normalized = normalizeMxPhone(prefs.phone);
    if (!normalized) return setError("El teléfono del dueño debe tener 10 dígitos.");
    setError("");
    const next = { ...prefs, phone: prefs.phone.replace(/\D/g, "").slice(-10) };
    setPrefs(next);
    await saveWhatsAppPrefs(next);
    setPrefsSaved(true);
    setStep(1);
  }

  async function nextFromAlerts() {
    await saveWhatsAppPrefs(prefs);
    setError("");
    setPrefsSaved(true);
    setStep(2);
  }

  async function sendTest() {
    const digits = prefs.phone.replace(/\D/g, "").slice(-10);
    if (digits.length !== 10) return setError("Falta el teléfono del dueño.");
    setError("");
    const enabled = ALERTS.filter((item) => prefs[item.key]).map((item) => item.label);
    const message = [
      "Prueba MESA",
      "Esta prueba solo abre WhatsApp; tú confirmas y envías el mensaje manualmente.",
      `Preferencias para avisos futuros: ${enabled.join(", ") || "ninguno"}.`,
    ].join("\n");
    await Linking.openURL(waMeUrl(digits, message));
    const next = { ...prefs, tested: true };
    setPrefs(next);
    await saveWhatsAppPrefs(next);
    setPrefsSaved(true);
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
        <Title>Clara — Asistente WhatsApp</Title>
        <Banner text="Mensajes con 1 clic y confirmación manual. El envío automático estará disponible próximamente." />
        <WizardProgress step={step} total={TOTAL_STEPS} label={`Paso ${step + 1} de ${TOTAL_STEPS} · wa.me`} />
        <Banner text="Las preferencias se guardan solo en este dispositivo; hoy no se envía nada automáticamente." />
        {prefsSaved ? <Banner tone="ok" text="Preferencias guardadas en este dispositivo" /> : null}
        {error ? <Banner tone="error" text={error} /> : null}

        {skipSaved ? (
          <ActionButton label="Listo" onPress={() => router.replace("/cuenta")} />
        ) : null}

        {!skipSaved && step === 0 ? (
          <View style={{ gap: space[12] }}>
            <Banner text="Teléfono del dueño para preparar mensajes en WhatsApp; tú confirmas y envías cada mensaje." />
            <Field
              label="Teléfono del dueño"
              keyboardType="phone-pad"
              value={prefs.phone}
              onChangeText={(phone) => {
                phoneEdited.current = true;
                setPrefs((current) => ({ ...current, phone }));
              }}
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

        {!skipSaved && step === 1 ? (
          <View style={{ gap: space[8] }}>
            <Banner text="Elige preferencias para avisos futuros. Hoy solo se guardan en este dispositivo; no se envían automáticamente." />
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

        {!skipSaved && step === 2 ? (
          <View style={{ gap: space[12] }}>
            <Banner text="Abre WhatsApp con un mensaje de prueba; tú confirmas y lo envías manualmente." />
            {prefs.tested ? <Banner tone="ok" text="Abrí WhatsApp con la prueba" /> : null}
            {prefs.tested ? (
              <ActionButton label="Listo" onPress={() => router.replace("/cuenta")} />
            ) : (
              <ActionButton label="Abrir prueba en WhatsApp" onPress={() => void sendTest()} />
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
                accessibilityLabel="Abrir otra prueba en WhatsApp"
                onPress={() => void sendTest()}
                style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                <Text style={[typography.label, { color: color.muted, fontFamily: fontFamily.semibold }]}>
                  Abrir otra prueba en WhatsApp
                </Text>
              </Pressable>
            )}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
