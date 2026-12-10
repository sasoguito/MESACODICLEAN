import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState, type ReactNode } from "react";
import { Alert, Platform, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { NotificationOut, PeyOnboardingStatus, WhatsAppStatusOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { WHATSAPP_TESTED_LABEL, loadWhatsAppPrefs } from "@/logic/whatsappPrefs";
import { Pill } from "@/ui/Pill";
import { Toast } from "@/ui/Toast";
import { ActionButton, Avatar, Banner, Screen, Title } from "@/ui/ui";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space[12] }}>
      <Text style={[typography.caption, { color: color.muted, textTransform: "uppercase", letterSpacing: 0.6 }]}>
        {title}
      </Text>
      <View
        style={{
          borderWidth: 1,
          borderColor: color.line,
          borderRadius: radius.card,
          padding: space[16],
          gap: space[12],
          backgroundColor: color.bg,
        }}>
        {children}
      </View>
    </View>
  );
}

export default function AccountScreen() {
  const { profile, refreshProfile, signOut } = useSession();
  const [onboarding, setOnboarding] = useState<PeyOnboardingStatus | null>(null);
  const [whatsapp, setWhatsapp] = useState<WhatsAppStatusOut | null>(null);
  const [localTested, setLocalTested] = useState(false);
  const [notes, setNotes] = useState<NotificationOut[]>([]);
  const [mode, setMode] = useState(profile?.business.mode ?? "solo");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    if (!profile || profile.user.role !== "owner") return undefined;
    let alive = true;
    Promise.all([
      mesa.onboarding().catch(() => null),
      mesa.whatsapp().catch(() => null),
      mesa.notifications().catch(() => ({ items: [] as NotificationOut[] })),
      loadWhatsAppPrefs(),
    ])
      .then(([peyStatus, waStatus, inbox, prefs]) => {
        if (!alive) return;
        if (peyStatus) setOnboarding(peyStatus);
        if (waStatus) setWhatsapp(waStatus);
        setNotes(inbox.items.slice(0, 5));
        setLocalTested(prefs.tested);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudo leer la cuenta.");
      });
    return () => {
      alive = false;
    };
  }, [profile]);

  useFocusEffect(load);

  if (!profile) return null;

  async function saveMode() {
    setError("");
    try {
      await mesa.updateBusiness({ mode });
      await refreshProfile();
      setNotice(mode === "colaborativo" ? "Ahora solo supervisas." : "Modo Solo: puedes vender.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cambiar el modo.");
    }
  }

  async function seed() {
    setError("");
    try {
      await mesa.seedDemo();
      setNotice("Catálogo demo cargado.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cargar el demo.");
    }
  }

  async function exit() {
    await signOut();
    router.replace("/login");
  }

  function confirmSignOut() {
    const run = () => {
      void exit();
    };
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm("¿Cerrar sesión en este dispositivo?")) run();
      return;
    }
    Alert.alert("Cerrar sesión", "Saldrás de MESA en este dispositivo.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Cerrar sesión", style: "destructive", onPress: run },
    ]);
  }

  const peyReady = Boolean(onboarding?.pey.linked || onboarding?.pey.clabe_configured);
  const missingClabe = Boolean(onboarding && !onboarding.pey.clabe_configured);
  const missingWebhook = Boolean(onboarding && !onboarding.pey.webhook_configured);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space[16], gap: space[20] }} keyboardShouldPersistTaps="handled">
        <Title>Cuenta</Title>
        <Banner text="MESA no toca tu dinero. CoDi se cobra en tu cuenta Pey." />
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}

        {profile.user.role === "owner" ? (
          <>
            <Section title="Negocio">
              <View style={{ flexDirection: "row", gap: space[12], alignItems: "center" }}>
                <Avatar
                  name={profile.business.name}
                  photoUrl={profile.business.photo_url}
                  size={64}
                  recyclingKey={`business-${profile.business.id}`}
                />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[typography.h2]} numberOfLines={1}>
                    {profile.business.name}
                  </Text>
                  <Text style={[typography.caption, { color: color.muted }]} numberOfLines={1}>
                    {profile.user.email ?? profile.business.owner_name}
                  </Text>
                  <Pill
                    label={profile.business.mode === "colaborativo" ? "Colaborativo" : "Solo"}
                    tone={profile.business.mode === "colaborativo" ? "codi" : "neutral"}
                  />
                </View>
              </View>

              <Text style={typography.caption}>Modo del negocio</Text>
              <View style={{ flexDirection: "row", gap: space[8] }}>
                {(["solo", "colaborativo"] as const).map((item) => (
                  <Pressable
                    key={item}
                    accessibilityRole="button"
                    accessibilityLabel={item === "solo" ? "Modo Solo" : "Modo Colaborativo"}
                    onPress={() => setMode(item)}
                    style={{
                      flex: 1,
                      minHeight: 52,
                      borderRadius: radius.control,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: mode === item ? color.ink : color.surface,
                    }}>
                    <Text
                      style={{
                        fontFamily: fontFamily.semibold,
                        color: mode === item ? color.bg : color.ink,
                      }}>
                      {item === "solo" ? "Solo" : "Colaborativo"}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <ActionButton label="Guardar modo" onPress={saveMode} />
              {profile.business.mode !== "colaborativo" ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Empleados"
                  onPress={() => router.push("/empleados")}
                  style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={[typography.label, { color: color.ink, fontFamily: fontFamily.semibold }]}>
                    Ver empleados
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cargar catálogo demo"
                onPress={() => void seed()}
                style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={[typography.caption, { color: color.muted }]}>Cargar catálogo demo</Text>
              </Pressable>
            </Section>

            <Section title="Cobros con Pey">
              <Text style={typography.body}>{onboarding?.state_label ?? "Pey sin configurar"}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
                <Pill
                  label={onboarding?.pey.api_key_configured ? "API key" : "Sin API key"}
                  tone={onboarding?.pey.api_key_configured ? "ok" : "warn"}
                />
                <Pill label={peyReady ? "CLABE" : "Sin CLABE"} tone={peyReady ? "ok" : "warn"} />
                <Pill
                  label={onboarding?.pey.webhook_configured ? "Webhook" : "Sin webhook"}
                  tone={onboarding?.pey.webhook_configured ? "ok" : "warn"}
                />
              </View>
              {missingClabe ? (
                <Banner tone="error" text="Falta la CLABE para recibir cobros CoDi en tu cuenta." />
              ) : null}
              {missingWebhook ? (
                <Banner tone="error" text="Falta el secreto del webhook; los pagos no se confirman solos." />
              ) : null}
              <ActionButton
                tone="codi"
                label="Asistente Pey"
                onPress={() => router.push("/pey" as Href)}
              />
            </Section>

            <Section title="Avisos">
              <Text style={[typography.body, { color: color.muted }]}>
                {localTested
                  ? WHATSAPP_TESTED_LABEL
                  : whatsapp?.configured
                    ? `WhatsApp ${whatsapp.whatsapp_number_masked ?? "listo"}`
                    : "WhatsApp sin configurar en este teléfono"}
              </Text>
              <ActionButton
                label="Asistente WhatsApp"
                onPress={() => router.push("/whatsapp" as Href)}
              />
              {notes.length > 0 ? (
                <View style={{ gap: space[8] }}>
                  <Text style={typography.caption}>Buzón</Text>
                  {notes.map((note) => (
                    <View
                      key={note.id}
                      style={{
                        backgroundColor: color.surface,
                        borderRadius: radius.control,
                        padding: space[12],
                        gap: 4,
                      }}>
                      <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>{note.title}</Text>
                      <Text style={[typography.caption, { color: color.muted }]}>{note.body}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </Section>
          </>
        ) : (
          <Section title="Negocio">
            <Banner text={`Código ${profile.employee?.code ?? ""}. Tu puesto está en Vender.`} />
          </Section>
        )}

        <Section title="Sesión">
          <Text style={[typography.caption, { color: color.muted }]}>
            Sales de MESA solo en este dispositivo.
          </Text>
          <ActionButton tone="outline" label="Cerrar sesión" onPress={confirmSignOut} />
        </Section>
      </ScrollView>
    </Screen>
  );
}
