import Ionicons from "@expo/vector-icons/Ionicons";
import * as Clipboard from "expo-clipboard";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { PaymentIntentOut, PeyOnboardingStatus } from "@/api/types";
import { useSession } from "@/auth/session";
import { PagoConfirmadoCard } from "@/features/sell/PagoConfirmadoCard";
import { isIntentPaid } from "@/features/sell/codiStatus";
import { maskWebhookUrl } from "@/logic/maskSecret";
import { refreshClabeThenOnboarding } from "@/logic/peyRefresh";
import { Sheet } from "@/ui/Sheet";
import { SkeletonList } from "@/ui/SkeletonList";
import { Toast } from "@/ui/Toast";
import { WizardProgress } from "@/ui/WizardProgress";
import { ActionButton, BackButton, Banner, Field, Screen, Title } from "@/ui/ui";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

const TOTAL_STEPS = 5;

const TEST_NO_SALE_COPY =
  "La prueba de $0.01 solo valida tu conexión y no genera venta. Los cobros CoDi hechos desde Vender sí aparecen en Ventas y Corte.";

const CONFIRM_COPY =
  "Esto puede redirigir los cobros CoDi a otra cuenta. ¿Confirmas con tu contraseña?";

type PendingSave = "api_key" | "clabe" | "webhook";

function stepFromOnboarding(next: PeyOnboardingStatus): number {
  if (next.state === "vinculado") return TOTAL_STEPS - 1;
  const current = next.steps.findIndex((item) => item.status === "current");
  if (current >= 0) return current;
  const lastDone = next.steps.map((item) => item.status).lastIndexOf("done");
  if (lastDone >= 0) return Math.min(lastDone, TOTAL_STEPS - 1);
  return 0;
}

export default function PeyWizardScreen() {
  const { profile } = useSession();
  const isOwner = profile?.user.role === "owner";

  const [status, setStatus] = useState<PeyOnboardingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [apiKey, setApiKey] = useState("");
  const [alias, setAlias] = useState("");
  const [holder, setHolder] = useState("");
  const [clabe, setClabe] = useState("");
  const [entity, setEntity] = useState<"PERSON" | "BUSINESS">("PERSON");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [webhookVisible, setWebhookVisible] = useState(false);
  const [intent, setIntent] = useState<PaymentIntentOut | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingSave, setPendingSave] = useState<PendingSave | null>(null);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  /** When true, guide taps keep the panel step; server refresh won't overwrite it. */
  const stepPinnedRef = useRef(false);

  const applyStatus = useCallback((next: PeyOnboardingStatus, syncStep = false) => {
    setStatus(next);
    if (syncStep) setStep(stepFromOnboarding(next));
    if (next.verification_intent) setIntent(next.verification_intent);
  }, []);

  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    void refreshClabeThenOnboarding()
      .then((next) => {
        if (!alive) return;
        applyStatus(next, !stepPinnedRef.current);
        setError("");
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudo leer el onboarding Pey.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [applyStatus]);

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

  async function refreshStatus() {
    const next = await refreshClabeThenOnboarding(status);
    setStatus(next);
    return next;
  }

  function openConfirm(kind: PendingSave) {
    setError("");
    if (kind === "api_key" && apiKey.trim().length < 8) {
      setError("La API key necesita al menos 8 caracteres.");
      return;
    }
    if (kind === "clabe") {
      const digits = clabe.replace(/\D/g, "");
      if (alias.trim().length < 2 || holder.trim().length < 2 || digits.length !== 18) {
        setError("Alias, titular y CLABE de 18 dígitos.");
        return;
      }
    }
    if (kind === "webhook" && webhookSecret.trim().length < 8) {
      setError("El secreto del webhook necesita 8+ caracteres.");
      return;
    }
    setConfirmPassword("");
    setPendingSave(kind);
  }

  function closeConfirm() {
    if (confirmBusy) return;
    setPendingSave(null);
    setConfirmPassword("");
  }

  async function confirmSave() {
    if (!pendingSave) return;
    if (!confirmPassword.trim()) {
      setError("Escribe tu contraseña actual.");
      return;
    }
    setConfirmBusy(true);
    setError("");
    try {
      if (pendingSave === "api_key") {
        await mesa.savePeyKey(apiKey.trim(), confirmPassword);
        setApiKey("");
        setNotice("API key guardada.");
        await refreshStatus();
        setStep(1);
      } else if (pendingSave === "clabe") {
        const digits = clabe.replace(/\D/g, "");
        await mesa.saveClabe({
          alias: alias.trim(),
          name: holder.trim(),
          clabe: digits,
          entity,
          current_password: confirmPassword,
        });
        setNotice("CLABE guardada. MESA no toca el dinero.");
        await refreshStatus();
        setStep(2);
      } else {
        await mesa.saveWebhookSecret(webhookSecret.trim(), confirmPassword);
        setWebhookSecret("");
        setNotice("Webhook configurado.");
        await refreshStatus();
        setStep(3);
      }
      setPendingSave(null);
      setConfirmPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar.");
    } finally {
      setConfirmBusy(false);
    }
  }

  async function testPenny() {
    setError("");
    try {
      const created = await mesa.peyTest001();
      setIntent(created);
      setNotice("QR de $0.01 listo. Paga desde tu banca y verifica.");
      await refreshStatus();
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
      const paid = isIntentPaid(checked);
      setNotice(paid ? "Prueba pagada." : `Estado: ${checked.status}`);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo verificar el pago.");
    }
  }

  const qr = intent?.qr_image_base64
    ? intent.qr_image_base64.startsWith("data:")
      ? intent.qr_image_base64
      : `data:image/png;base64,${intent.qr_image_base64}`
    : null;

  const missingClabe = Boolean(status && !status.pey.clabe_configured);
  const missingWebhook = Boolean(status && !status.pey.webhook_configured);
  const vinculado = status?.state === "vinculado" || status?.state_label === "Vinculado";
  const intentPaid = intent ? isIntentPaid(intent) : false;
  const guideSteps =
    status?.steps?.length === TOTAL_STEPS
      ? status.steps
      : [
          { key: "api", title: "API key", description: "", status: "pending", action: null },
          { key: "clabe", title: "CLABE", description: "", status: "pending", action: null },
          { key: "webhook", title: "Webhook", description: "", status: "pending", action: null },
          { key: "test", title: "Prueba $0.01", description: "", status: "pending", action: null },
          { key: "done", title: "Listo", description: "", status: "pending", action: null },
        ];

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
        <Title>Asistente Pey</Title>

        {!isOwner ? (
          <Banner text="Solo el dueño conecta Pey. Pídele que configure CoDi en Cuenta." />
        ) : null}

        {loading ? (
          <SkeletonList count={5} accessibilityLabel="Cargando asistente Pey" />
        ) : (
          <>
            <WizardProgress
              step={step}
              total={TOTAL_STEPS}
              label={`${status?.state_label ?? "Conecta CoDi"} · paso ${step + 1} de ${TOTAL_STEPS}`}
            />

            {status?.message ? <Banner text={status.message} /> : null}
            {vinculado ? <Banner tone="ok" text={TEST_NO_SALE_COPY} /> : null}
            {isOwner && missingClabe && step >= 1 ? (
              <Banner
                tone="error"
                text="Falta la CLABE. Sin ella Pey no puede depositar los cobros CoDi en tu cuenta."
              />
            ) : null}
            {isOwner && missingWebhook && step >= 2 ? (
              <Banner
                tone="error"
                text="Falta el secreto del webhook. Sin él no llega la confirmación automática de pago."
              />
            ) : null}
            {error ? <Banner tone="error" text={error} /> : null}
            {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}

            <View style={{ gap: space[8] }}>
              {guideSteps.map((item, index) => {
                const done = item.status === "done" || status?.steps[index]?.status === "done";
                const active = step === index;
                return (
                  <Pressable
                    key={item.key}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}${done ? ", listo" : ""}`}
                    onPress={() => {
                      setError("");
                      stepPinnedRef.current = true;
                      setStep(index);
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: space[12],
                      paddingVertical: space[8],
                      paddingHorizontal: space[4],
                      borderBottomWidth: 1,
                      borderBottomColor: color.line,
                    }}>
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: radius.pill,
                        backgroundColor: done ? color.okSoft : active ? color.ink : color.surface,
                        alignItems: "center",
                        justifyContent: "center",
                      }}>
                      {done ? (
                        <Ionicons name="checkmark" size={16} color={color.ok} />
                      ) : (
                        <Text
                          style={[
                            typography.caption,
                            { color: active ? color.bg : color.muted, fontFamily: fontFamily.semibold },
                          ]}>
                          {index + 1}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          typography.label,
                          {
                            fontFamily: fontFamily.semibold,
                            color: done ? color.muted : color.ink,
                            textDecorationLine: done ? "line-through" : "none",
                          },
                        ]}>
                        {item.title}
                      </Text>
                      {item.description ? (
                        <Text style={[typography.caption, { color: color.muted }]} numberOfLines={2}>
                          {item.description}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {isOwner && step === 0 ? (
              <View style={{ gap: space[12] }}>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Abrir portal de desarrolladores"
                  onPress={() => {
                    if (status) void Linking.openURL(status.portal_developers_url);
                  }}
                  style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={[typography.body, { color: color.codi, fontFamily: fontFamily.semibold }]}>
                    Abrir portal de desarrolladores
                  </Text>
                </Pressable>
                <Field label="API key de Pey" autoCapitalize="none" value={apiKey} onChangeText={setApiKey} />
                <ActionButton label="Guardar API key" onPress={() => openConfirm("api_key")} />
              </View>
            ) : null}

            {isOwner && step === 1 ? (
              <View style={{ gap: space[12] }}>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Abrir portal financiero"
                  onPress={() => {
                    if (status) void Linking.openURL(status.portal_finance_url);
                  }}
                  style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={[typography.body, { color: color.codi, fontFamily: fontFamily.semibold }]}>
                    Abrir portal financiero
                  </Text>
                </Pressable>
                {!status?.pey.clabe_configured ? (
                  <Banner text="Pega tu CLABE de 18 dígitos. El dinero llega a esa cuenta, no a MESA." />
                ) : (
                  <Banner
                    tone="ok"
                    text={`CLABE lista${status.pey.clabe_last4 ? ` ···${status.pey.clabe_last4}` : status.pey.clabe_masked ? ` ${status.pey.clabe_masked}` : ""}.`}
                  />
                )}
                <Field label="Alias" value={alias} onChangeText={setAlias} />
                <Field label="Titular" value={holder} onChangeText={setHolder} />
                <Field label="CLABE" keyboardType="number-pad" value={clabe} onChangeText={setClabe} />
                <View style={{ flexDirection: "row", gap: space[8] }}>
                  {(["PERSON", "BUSINESS"] as const).map((item) => (
                    <Pressable
                      key={item}
                      accessibilityRole="button"
                      onPress={() => setEntity(item)}
                      style={{
                        flex: 1,
                        minHeight: 44,
                        borderRadius: radius.control,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: entity === item ? color.ink : color.surface,
                      }}>
                      <Text
                        style={{
                          fontFamily: fontFamily.semibold,
                          color: entity === item ? color.bg : color.ink,
                        }}>
                        {item === "PERSON" ? "Persona" : "Negocio"}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <ActionButton label="Guardar CLABE" onPress={() => openConfirm("clabe")} />
              </View>
            ) : null}

            {isOwner && step === 2 ? (
              <View style={{ gap: space[12] }}>
                {missingWebhook ? (
                  <Banner
                    tone="error"
                    text="Sin el secreto del webhook, los pagos CoDi quedan por conciliar a mano."
                  />
                ) : (
                  <Banner tone="ok" text="Webhook configurado." />
                )}

                {status?.pey.webhook_url ? (
                  <View style={{ gap: space[8] }}>
                    <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>
                      URL del webhook
                    </Text>
                    <Text selectable style={[typography.caption, { color: color.muted }]}>
                      {webhookVisible
                        ? status.pey.webhook_url
                        : maskWebhookUrl(status.pey.webhook_url)}
                    </Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
                      <ActionButton
                        tone="outline"
                        label={webhookVisible ? "Ocultar" : "Mostrar"}
                        onPress={() => setWebhookVisible((current) => !current)}
                      />
                      <ActionButton
                        label="Copiar URL"
                        onPress={async () => {
                          if (status?.pey.webhook_url) {
                            await Clipboard.setStringAsync(status.pey.webhook_url);
                            setNotice("URL copiada. Pégala en el portal de Pey.");
                          }
                        }}
                      />
                    </View>
                    <Text style={[typography.caption, { color: color.muted }]}>
                      Pega esta URL en portal.pey.mx → Desarrollador → Webhooks.
                    </Text>
                  </View>
                ) : null}

                <Field
                  label="Webhook secret"
                  autoCapitalize="none"
                  value={webhookSecret}
                  onChangeText={setWebhookSecret}
                />
                <ActionButton label="Guardar webhook" onPress={() => openConfirm("webhook")} />
              </View>
            ) : null}

            {isOwner && step === 3 ? (
              <View style={{ gap: space[12] }}>
                <Banner text="Genera un cobro de $0.01 MXN para comprobar que Pey responde." />
                <ActionButton tone="codi" label="Generar cobro de prueba $0.01" onPress={testPenny} />
              </View>
            ) : null}

            {isOwner && step === 4 ? (
              <View style={{ gap: space[12] }}>
                {intent ? (
                  intentPaid ? (
                    <PagoConfirmadoCard
                      intent={intent}
                      footnote="Esta prueba de $0.01 solo valida tu conexión con Pey y no se registra como venta ni entra al corte. Los cobros CoDi hechos desde Vender sí aparecen en Supervisar, Ventas y Corte."
                    />
                  ) : (
                    <View style={{ alignItems: "center", gap: space[8] }}>
                      {qr ? <Image source={{ uri: qr }} style={{ width: 240, height: 240 }} /> : null}
                      <Text selectable style={typography.caption}>
                        {intent.qr_string}
                      </Text>
                    </View>
                  )
                ) : (
                  <Banner text="Primero genera el cobro de prueba en el paso anterior." />
                )}
                {intent && !intentPaid ? (
                  <ActionButton label="Ya pagué, verificar" onPress={verify} />
                ) : null}
                {!intent ? (
                  <ActionButton tone="codi" label="Generar cobro de prueba $0.01" onPress={testPenny} />
                ) : null}
              </View>
            ) : null}

            {!isOwner && status ? (
              <Banner
                tone="ok"
                text={
                  vinculado
                    ? "Pey ya está vinculado. Puedes cobrar CoDi desde Vender."
                    : "Pey aún no está listo. El dueño debe terminarlo en este asistente."
                }
              />
            ) : null}
          </>
        )}
      </ScrollView>

      <Sheet
        visible={pendingSave !== null}
        onClose={closeConfirm}
        title="Confirmar cambio"
        accessibilityLabel="Confirmar cambio de integración Pey"
        onEnter={() => void confirmSave()}>
        <View style={{ gap: space[12] }}>
          <Banner tone="error" text={CONFIRM_COPY} />
          <Field
            label="Contraseña actual"
            secureTextEntry
            autoCapitalize="none"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
          />
          <ActionButton
            label={confirmBusy ? "Guardando…" : "Confirmar"}
            onPress={() => void confirmSave()}
          />
          <ActionButton tone="outline" label="Cancelar" onPress={closeConfirm} />
        </View>
      </Sheet>
    </Screen>
  );
}
