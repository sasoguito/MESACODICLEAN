import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { NotificationOut, PeyOnboardingStatus, WhatsAppStatusOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { WHATSAPP_TESTED_LABEL, loadWhatsAppPrefs } from "@/logic/whatsappPrefs";
import { rules } from "@/logic/rules";
import { ActionButton, Avatar, Banner, Screen, Title, font } from "@/ui/ui";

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

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Title>Cuenta</Title>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <Avatar
            name={profile.business.name}
            photoUrl={profile.business.photo_url}
            size={64}
            recyclingKey={`business-${profile.business.id}`}
          />
          <View>
            <Text style={{ fontFamily: font.semibold, fontSize: 18, color: rules.ink }}>{profile.business.name}</Text>
            <Text style={{ fontFamily: font.regular, color: rules.muted }}>
              {profile.user.email ?? profile.employee?.nickname}
            </Text>
          </View>
        </View>
        <Banner text="MESA no toca tu dinero. CoDi se cobra en tu cuenta Pey." />
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Banner tone="ok" text={notice} /> : null}
        {profile.user.role === "owner" ? (
          <>
            <Text style={{ fontFamily: font.medium, color: rules.muted }}>Modo del negocio</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              {(["solo", "colaborativo"] as const).map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityLabel={item === "solo" ? "Modo Solo" : "Modo Colaborativo"}
                  onPress={() => setMode(item)}
                  style={{
                    flex: 1,
                    minHeight: 52,
                    borderRadius: 14,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: mode === item ? rules.ink : rules.paper,
                  }}>
                  <Text style={{ fontFamily: font.semibold, color: mode === item ? rules.paper : rules.ink }}>
                    {item === "solo" ? "Solo" : "Colaborativo"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ActionButton label="Guardar modo" onPress={saveMode} />
            <ActionButton tone="codi" label="Asistente Pey (5 pasos)" onPress={() => router.push("/pey" as Href)} />
            <Text style={{ fontFamily: font.regular, color: rules.muted }}>
              {onboarding?.state_label ?? "Pey sin leer"} · {onboarding?.pey.clabe_configured ? "CLABE lista" : "sin CLABE"}
            </Text>
            <ActionButton
              tone="outline"
              label="Asistente WhatsApp (3 pasos)"
              onPress={() => router.push("/whatsapp" as Href)}
            />
            <Text style={{ fontFamily: font.regular, color: rules.muted }}>
              {localTested
                ? WHATSAPP_TESTED_LABEL
                : whatsapp?.configured
                  ? `WhatsApp ${whatsapp.whatsapp_number_masked ?? "listo"}`
                  : "WhatsApp sin configurar en este teléfono"}
            </Text>
            {profile.business.mode !== "colaborativo" ? (
              <ActionButton tone="outline" label="Empleados" onPress={() => router.push("/empleados")} />
            ) : null}
            <ActionButton tone="outline" label="Cargar catálogo demo" onPress={seed} />
            {notes.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Text style={{ fontFamily: font.medium, color: rules.muted }}>Buzón</Text>
                {notes.map((note) => (
                  <View
                    key={note.id}
                    style={{
                      backgroundColor: rules.paper,
                      borderRadius: rules.radius,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: rules.line,
                    }}>
                    <Text style={{ fontFamily: font.semibold, color: rules.ink }}>{note.title}</Text>
                    <Text style={{ fontFamily: font.regular, color: rules.muted }}>{note.body}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        ) : (
          <Banner text={`Código ${profile.employee?.code ?? ""}. Tu puesto está en Vender.`} />
        )}
        <ActionButton tone="outline" label="Cerrar sesión" onPress={exit} />
      </ScrollView>
    </Screen>
  );
}
