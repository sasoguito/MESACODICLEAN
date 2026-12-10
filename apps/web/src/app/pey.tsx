import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { PaymentIntentOut, PeyOnboardingStatus } from "@/api/types";
import { rules } from "@/logic/rules";
import { ActionButton, BackButton, Banner, Field, Screen, Title, font } from "@/ui/ui";

export default function PeyWizardScreen() {
  const [status, setStatus] = useState<PeyOnboardingStatus | null>(null);
  const [step, setStep] = useState(0);
  const [apiKey, setApiKey] = useState("");
  const [alias, setAlias] = useState("");
  const [holder, setHolder] = useState("");
  const [clabe, setClabe] = useState("");
  const [entity, setEntity] = useState<"PERSON" | "BUSINESS">("PERSON");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [intent, setIntent] = useState<PaymentIntentOut | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    let alive = true;
    mesa
      .onboarding()
      .then((next) => {
        if (!alive) return;
        setStatus(next);
        const current = next.steps.findIndex((item) => item.status === "current");
        if (current >= 0) setStep(current);
        if (next.verification_intent) setIntent(next.verification_intent);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudo leer el onboarding Pey.");
      });
    return () => {
      alive = false;
    };
  }, []);

  useFocusEffect(load);

  async function saveKey() {
    if (apiKey.trim().length < 8) return setError("La API key necesita al menos 8 caracteres.");
    setError("");
    try {
      await mesa.savePeyKey(apiKey.trim());
      setApiKey("");
      setNotice("API key guardada.");
      setStatus(await mesa.onboarding());
      setStep(1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar la API key.");
    }
  }

  async function saveBank() {
    const digits = clabe.replace(/\D/g, "");
    if (alias.trim().length < 2 || holder.trim().length < 2 || digits.length !== 18) {
      return setError("Alias, titular y CLABE de 18 dígitos.");
    }
    setError("");
    try {
      await mesa.saveClabe({ alias: alias.trim(), name: holder.trim(), clabe: digits, entity });
      setNotice("CLABE guardada. MESA no toca el dinero.");
      setStatus(await mesa.onboarding());
      setStep(2);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar la CLABE.");
    }
  }

  async function saveWebhook() {
    if (webhookSecret.trim().length < 8) return setError("El secreto del webhook necesita 8+ caracteres.");
    setError("");
    try {
      await mesa.saveWebhookSecret(webhookSecret.trim());
      setWebhookSecret("");
      setNotice("Webhook configurado.");
      setStatus(await mesa.onboarding());
      setStep(3);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar el webhook.");
    }
  }

  async function testPenny() {
    setError("");
    try {
      const created = await mesa.peyTest001();
      setIntent(created);
      setNotice("QR de $0.01 listo. Paga desde tu banca y verifica.");
      setStatus(await mesa.onboarding());
      setStep(4);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo crear la prueba de $0.01.");
    }
  }

  async function verify() {
    if (!intent) return;
    setError("");
    try {
      const checked = await mesa.verifyIntent(intent.id);
      setIntent(checked);
      setNotice(checked.status === "paid" || checked.paid_at ? "Prueba pagada." : `Estado: ${checked.status}`);
      setStatus(await mesa.onboarding());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo verificar el pago.");
    }
  }

  const qr = intent?.qr_image_base64
    ? intent.qr_image_base64.startsWith("data:")
      ? intent.qr_image_base64
      : `data:image/png;base64,${intent.qr_image_base64}`
    : null;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, maxWidth: 480, width: "100%", alignSelf: "center" }}>
        <BackButton fallback="/cuenta" />
        <Title>Asistente Pey</Title>
        <Text style={{ fontFamily: font.medium, color: rules.muted }}>
          {status?.state_label ?? "Conecta CoDi a tu cuenta"} · paso {step + 1} de 5
        </Text>
        {status?.message ? <Banner text={status.message} /> : null}
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Banner tone="ok" text={notice} /> : null}
        {status?.steps.map((item, index) => (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            onPress={() => setStep(index)}
            style={{
              padding: 12,
              borderRadius: rules.radius,
              backgroundColor: step === index ? rules.ink : rules.paper,
              borderWidth: 1,
              borderColor: rules.line,
            }}>
            <Text style={{ fontFamily: font.semibold, color: step === index ? rules.paper : rules.ink }}>
              {item.title}
            </Text>
            <Text style={{ fontFamily: font.regular, color: step === index ? "#D0D5DD" : rules.muted }}>
              {item.description}
            </Text>
          </Pressable>
        ))}
        {step === 0 ? (
          <View style={{ gap: 10 }}>
            <ActionButton
              tone="outline"
              label="Abrir portal de desarrolladores"
              onPress={async () => {
                if (status) await Linking.openURL(status.portal_developers_url);
              }}
            />
            <Field label="API key de Pey" autoCapitalize="none" value={apiKey} onChangeText={setApiKey} />
            <ActionButton label="Guardar API key" onPress={saveKey} />
          </View>
        ) : null}
        {step === 1 ? (
          <View style={{ gap: 10 }}>
            <ActionButton
              tone="outline"
              label="Abrir portal financiero"
              onPress={async () => {
                if (status) await Linking.openURL(status.portal_finance_url);
              }}
            />
            <Field label="Alias" value={alias} onChangeText={setAlias} />
            <Field label="Titular" value={holder} onChangeText={setHolder} />
            <Field label="CLABE" keyboardType="number-pad" value={clabe} onChangeText={setClabe} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              {(["PERSON", "BUSINESS"] as const).map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  onPress={() => setEntity(item)}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    borderRadius: 12,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: entity === item ? rules.ink : rules.paper,
                  }}>
                  <Text style={{ fontFamily: font.semibold, color: entity === item ? rules.paper : rules.ink }}>
                    {item === "PERSON" ? "Persona" : "Negocio"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ActionButton label="Guardar CLABE" onPress={saveBank} />
          </View>
        ) : null}
        {step === 2 ? (
          <View style={{ gap: 10 }}>
            <Banner text="Pega el secreto del webhook de Pey. Sin eso no llega la confirmación automática." />
            <Field
              label="Webhook secret"
              autoCapitalize="none"
              value={webhookSecret}
              onChangeText={setWebhookSecret}
            />
            <ActionButton label="Guardar webhook" onPress={saveWebhook} />
          </View>
        ) : null}
        {step === 3 || step === 4 ? (
          <View style={{ gap: 10 }}>
            <ActionButton tone="codi" label="Generar cobro de prueba $0.01" onPress={testPenny} />
            {intent ? (
              <View style={{ alignItems: "center", gap: 8 }}>
                {qr ? <Image source={{ uri: qr }} style={{ width: 180, height: 180 }} /> : null}
                <Text selectable style={{ fontFamily: font.regular }}>
                  {intent.qr_string}
                </Text>
                <ActionButton label="Ya pagué, verificar" onPress={verify} />
              </View>
            ) : null}
            <ActionButton tone="outline" label="Volver a Cuenta" onPress={() => router.replace("/cuenta")} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
