import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { PeyIntegrationOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { rules } from "@/logic/rules";
import { ActionButton, Avatar, Banner, Field, Screen, Title, font } from "@/ui/ui";

export default function AccountScreen() {
  const { profile, refreshProfile, signOut } = useSession();
  const [pey, setPey] = useState<PeyIntegrationOut | null>(null);
  const [mode, setMode] = useState(profile?.business.mode ?? "solo");
  const [apiKey, setApiKey] = useState("");
  const [alias, setAlias] = useState("");
  const [holder, setHolder] = useState("");
  const [clabe, setClabe] = useState("");
  const [entity, setEntity] = useState<"PERSON" | "BUSINESS">("PERSON");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    let alive = true;
    mesa
      .pey()
      .then((status) => {
        if (alive) setPey(status);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudo leer Pey.");
      });
    return () => {
      alive = false;
    };
  }, []);

  useFocusEffect(load);

  if (!profile) return null;

  async function saveMode() {
    setError("");
    try {
      await mesa.updateBusiness({ mode });
      await refreshProfile();
      setNotice(mode === "colaborativo" ? "Ahora solo supervisas. Vender responde 403." : "Modo Solo: puedes vender.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cambiar el modo.");
    }
  }

  async function savePey() {
    setError("");
    const digits = clabe.replace(/\D/g, "");
    const wantsClabe = Boolean(alias.trim() || holder.trim() || digits);
    if (!apiKey.trim() && !wantsClabe) return setError("Escribe la API key o la CLABE.");
    if (wantsClabe && (alias.trim().length < 2 || holder.trim().length < 2 || digits.length !== 18)) {
      return setError("La CLABE necesita alias, titular y 18 dígitos.");
    }
    try {
      if (apiKey.trim()) await mesa.savePeyKey(apiKey.trim());
      if (wantsClabe) {
        await mesa.saveClabe({ alias: alias.trim(), name: holder.trim(), clabe: digits, entity });
      }
      setPey(await mesa.pey());
      setApiKey("");
      setNotice("Pey quedó guardado. MESA no toca el dinero.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar Pey.");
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
          <Avatar name={profile.business.name} photoUrl={profile.business.photo_url} size={64} />
          <View>
            <Text style={{ fontFamily: font.semibold, fontSize: 18, color: rules.ink }}>{profile.business.name}</Text>
            <Text style={{ fontFamily: font.regular, color: rules.muted }}>{profile.user.email ?? profile.employee?.nickname}</Text>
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
                <Pressable key={item} accessibilityRole="button" onPress={() => setMode(item)} style={{ flex: 1, minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: mode === item ? rules.ink : rules.paper }}>
                  <Text style={{ fontFamily: font.semibold, color: mode === item ? rules.paper : rules.ink }}>{item === "solo" ? "Solo" : "Colaborativo"}</Text>
                </Pressable>
              ))}
            </View>
            <ActionButton label="Guardar modo" onPress={saveMode} />
            <ActionButton tone="outline" label="Empleados" onPress={() => router.push("/empleados")} />
            <Field label="API key de Pey" optional autoCapitalize="none" value={apiKey} onChangeText={setApiKey} />
            <Text style={{ fontFamily: font.regular, color: rules.muted }}>
              {pey?.api_key_configured ? `Llave ${pey.api_key_masked ?? "guardada"}` : "Sin API key"} · {pey?.clabe_configured ? `CLABE ${pey.clabe_masked ?? ""}` : "Sin CLABE"} · {pey?.codi_status ?? "CoDi sin estado"}
            </Text>
            <Field label="Alias" optional value={alias} onChangeText={setAlias} />
            <Field label="Titular" optional value={holder} onChangeText={setHolder} />
            <Field label="CLABE" optional keyboardType="number-pad" value={clabe} onChangeText={setClabe} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              {(["PERSON", "BUSINESS"] as const).map((item) => (
                <Pressable key={item} accessibilityRole="button" onPress={() => setEntity(item)} style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: entity === item ? rules.ink : rules.paper }}>
                  <Text style={{ fontFamily: font.semibold, color: entity === item ? rules.paper : rules.ink }}>{item === "PERSON" ? "Persona" : "Negocio"}</Text>
                </Pressable>
              ))}
            </View>
            <ActionButton tone="codi" label="Guardar Pey" onPress={savePey} />
          </>
        ) : (
          <Banner text={`Código ${profile.employee?.code ?? ""}. Tu puesto está en Vender.`} />
        )}
        <ActionButton tone="outline" label="Cerrar sesión" onPress={exit} />
      </ScrollView>
    </Screen>
  );
}
