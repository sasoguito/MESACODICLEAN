import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { WhatsAppStatusOut } from "@/api/types";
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
  { key: "daily_report", label: "Reporte diario" },
  { key: "codi_reconciled", label: "CoDi conciliado" },
  { key: "codi_not_received", label: "CoDi no recibido" },
  { key: "product_sold_out", label: "Producto agotado" },
  { key: "employee_no_go", label: "Falta de asistencia" },
];

export default function WhatsAppWizardScreen() {
  const [step, setStep] = useState(0);
  const [prefs, setPrefs] = useState<WhatsAppPrefs>(defaultWhatsAppPrefs());
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<WhatsAppStatusOut | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    let alive = true;
    Promise.all([loadWhatsAppPrefs(), mesa.whatsapp().catch(() => null)])
      .then(([local, remote]) => {
        if (!alive) return;
        setPrefs(local);
        if (remote) setStatus(remote);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudo leer WhatsApp.");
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
    if (!normalized) return setError("El teléfono de alertas debe tener 10 dígitos.");
    setError("");
    const next = { ...prefs, phone: prefs.phone.replace(/\D/g, "").slice(-10) };
    setPrefs(next);
    await saveWhatsAppPrefs(next);
    setStep(1);
  }

  async function nextFromAlerts() {
    await saveWhatsAppPrefs(prefs);
    setStep(2);
  }

  async function sendTest() {
    const digits = prefs.phone.replace(/\D/g, "").slice(-10);
    if (digits.length !== 10) return setError("Falta el teléfono de alertas.");
    setError("");
    const message = [
      "Prueba MESA",
      "Reporte diario, CoDi y faltas llegan aquí.",
      `Avisos: ${ALERTS.filter((item) => prefs[item.key]).map((item) => item.label).join(", ") || "ninguno"}.`,
      "MESA no envía spam de ventas.",
    ].join("\n");
    await Linking.openURL(waMeUrl(digits, message));
    try {
      if (token.trim().length >= 10) {
        const remote = await mesa.connectWhatsapp({
          whatsapp_number: normalizeMxPhone(digits) ?? digits,
          whatsapp_api_token: token.trim(),
        });
        setStatus(remote);
        try {
          await mesa.testWhatsapp();
        } catch {
          // wa.me already opened; backend test is best-effort
        }
      }
      const next = { ...prefs, tested: true };
      setPrefs(next);
      await saveWhatsAppPrefs(next);
      setNotice("Mensaje de prueba abierto en WhatsApp.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo marcar WhatsApp.");
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, maxWidth: 480, width: "100%", alignSelf: "center" }}>
        <BackButton fallback="/cuenta" />
        <Title>WhatsApp</Title>
        <Text style={{ fontFamily: font.medium, color: rules.muted }}>Paso {step + 1} de 3 · Opción A (wa.me)</Text>
        {status?.configured ? (
          <Banner tone="ok" text={`Backend configurado: ${status.whatsapp_number_masked ?? "número guardado"}`} />
        ) : (
          <Banner text="MESA abre WhatsApp con el mensaje listo. El envío lo confirmas tú." />
        )}
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Banner tone="ok" text={notice} /> : null}
        {step === 0 ? (
          <View style={{ gap: 10 }}>
            <Banner text="Solo cinco avisos operativos. Nunca publicidad ni spam de ventas normales." />
            <Field
              label="Teléfono de alertas"
              keyboardType="phone-pad"
              value={prefs.phone}
              onChangeText={(phone) => setPrefs((current) => ({ ...current, phone }))}
            />
            <ActionButton label="Continuar" onPress={nextFromPhone} />
            <ActionButton tone="outline" label="Omitir" onPress={skip} />
          </View>
        ) : null}
        {step === 1 ? (
          <View style={{ gap: 10 }}>
            <Banner text="También puedes compartir el código MESA-APODO-XXXX e invite_url por WhatsApp." />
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
            <ActionButton label="Continuar" onPress={nextFromAlerts} />
            <ActionButton tone="outline" label="Omitir" onPress={skip} />
          </View>
        ) : null}
        {step === 2 ? (
          <View style={{ gap: 10 }}>
            <Field
              label="Token Meta (opcional, envío automático)"
              optional
              autoCapitalize="none"
              value={token}
              onChangeText={setToken}
            />
            <ActionButton label="Enviar mensaje de prueba a mi WhatsApp" onPress={sendTest} />
            <ActionButton tone="outline" label="Listo" onPress={() => router.replace("/cuenta")} />
            <ActionButton tone="outline" label="Omitir" onPress={skip} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
