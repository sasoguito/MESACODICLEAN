import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa, setTokens } from "@/api/client";
import { useSession } from "@/auth/session";
import { pickCompressedSquarePhoto } from "@/logic/image";
import { normalizeMxPhone } from "@/logic/money";
import { MIN_PASSWORD_LENGTH, validateNewPassword } from "@/logic/passwordRules";
import { rules } from "@/logic/rules";
import { PasswordField } from "@/ui/PasswordField";
import { ActionButton, Avatar, BackButton, Banner, Field, Screen, Title, font } from "@/ui/ui";

type Draft = {
  ownerName: string;
  email: string;
  password: string;
  confirmPassword: string;
  phone: string;
  businessName: string;
  mode: "solo" | "colaborativo";
  photoUrl: string | null;
  stallName: string;
  street: string;
  colony: string;
  municipality: string;
  state: string;
  postalCode: string;
  reference: string;
  apiKey: string;
  alias: string;
  holder: string;
  clabe: string;
  entity: "PERSON" | "BUSINESS";
};

const empty: Draft = {
  ownerName: "",
  email: "",
  password: "",
  confirmPassword: "",
  phone: "",
  businessName: "",
  mode: "solo",
  photoUrl: null,
  stallName: "",
  street: "",
  colony: "",
  municipality: "",
  state: "",
  postalCode: "",
  reference: "",
  apiKey: "",
  alias: "",
  holder: "",
  clabe: "",
  entity: "PERSON",
};

export default function RegisterScreen() {
  const { signIn } = useSession();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(empty);
  const [error, setError] = useState("");

  function patch(partial: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...partial }));
  }

  async function pickPhoto() {
    const result = await pickCompressedSquarePhoto();
    if (!result.ok) {
      if (result.reason === "cancel") return;
      if (result.reason === "too_heavy") patch({ photoUrl: null });
      setError(result.message);
      return;
    }
    setError("");
    patch({ photoUrl: result.dataUrl });
  }

  function next() {
    setError("");
    if (step === 0) {
      if (draft.ownerName.trim().length < 2) return setError("Escribe tu nombre.");
      if (!draft.email.includes("@")) return setError("Escribe un correo válido.");
      const passwordCheck = validateNewPassword(draft.password, draft.confirmPassword);
      if (!passwordCheck.ok) return setError(passwordCheck.error);
      if (!normalizeMxPhone(draft.phone)) return setError("El teléfono debe tener 10 dígitos.");
    }
    if (step === 1 && draft.businessName.trim().length < 2) return setError("Escribe el nombre del negocio.");
    if (step === 2 && draft.stallName.trim().length < 2) return setError("Escribe el nombre del puesto.");
    setStep((value) => value + 1);
  }

  async function create() {
    setError("");
    const clabe = draft.clabe.replace(/\D/g, "");
    const wantsClabe = Boolean(draft.alias.trim() || draft.holder.trim() || clabe);
    if (wantsClabe && (draft.alias.trim().length < 2 || draft.holder.trim().length < 2 || clabe.length !== 18)) {
      setError("Para la CLABE llena alias, titular y 18 dígitos. Si no la tienes, déjalos vacíos.");
      return;
    }
    const phone = normalizeMxPhone(draft.phone);
    if (!phone) return setError("El teléfono debe tener 10 dígitos.");
    let auth;
    try {
      auth = await mesa.register({
        business_name: draft.businessName.trim(),
        mode: draft.mode,
        owner_name: draft.ownerName.trim(),
        email: draft.email.trim().toLowerCase(),
        password: draft.password,
        owner_phone: phone,
        photo_url: draft.photoUrl,
        street: draft.street.trim() || null,
        colony: draft.colony.trim() || null,
        municipality: draft.municipality.trim() || null,
        state: draft.state.trim() || null,
        postal_code: draft.postalCode.trim() || null,
        reference: draft.reference.trim() || null,
        timezone: "America/Mexico_City",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("Ese correo ya tiene una cuenta. Entra o usa otro correo.");
        return;
      }
      setError(err instanceof ApiError ? err.message : "No se pudo crear el negocio.");
      return;
    }

    setTokens(auth.access_token, auth.refresh_token);
    const address = [draft.street, draft.colony, draft.municipality, draft.state, draft.postalCode]
      .map((part) => part.trim())
      .filter(Boolean)
      .join(", ");
    let peyDeferred = false;
    try {
      await mesa.createStall({ name: draft.stallName.trim(), address: address || null });
      if (draft.apiKey.trim()) await mesa.savePeyKey(draft.apiKey.trim(), draft.password);
      if (wantsClabe) {
        await mesa.saveClabe({
          alias: draft.alias.trim(),
          name: draft.holder.trim(),
          clabe,
          entity: draft.entity,
          current_password: draft.password,
        });
      }
    } catch {
      // Cuenta ya creada: no mostrar "correo ya tiene cuenta"; Pey se configura en Cuenta.
      peyDeferred = true;
    }
    await signIn(auth);
    if (peyDeferred) {
      Alert.alert(
        "Cuenta lista",
        "Tu cuenta se creó. Pey se puede configurar después en Cuenta.",
      );
    }
    router.replace("/");
  }

  const emailTaken = error.startsWith("Ese correo ya tiene una cuenta");

  const titles = ["Tu cuenta", "Tu negocio", "Tu puesto", "Pey CoDi"];

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14, maxWidth: 480, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
        <BackButton fallback="/login" onPress={step > 0 ? () => setStep((value) => value - 1) : undefined} />
        <Text style={{ fontFamily: font.medium, color: rules.muted }}>Paso {step + 1} de 4</Text>
        <Title>{titles[step] ?? "Registro"}</Title>
        {error ? <Banner tone="error" text={error} /> : null}
        {emailTaken ? (
          <Pressable accessibilityRole="link" onPress={() => router.replace("/login")}>
            <Text style={{ fontFamily: font.semibold, color: rules.ink, textDecorationLine: "underline" }}>
              Entrar
            </Text>
          </Pressable>
        ) : null}
        {step === 0 ? (
          <>
            <Field label="Nombre*" value={draft.ownerName} onChangeText={(ownerName) => patch({ ownerName })} />
            <Field label="Correo*" autoCapitalize="none" keyboardType="email-address" value={draft.email} onChangeText={(email) => patch({ email })} />
            <PasswordField
              label="Contraseña*"
              textContentType="newPassword"
              autoComplete="new-password"
              value={draft.password}
              onChangeText={(password) => patch({ password })}
            />
            <PasswordField
              label="Confirmar contraseña*"
              textContentType="newPassword"
              autoComplete="new-password"
              value={draft.confirmPassword}
              onChangeText={(confirmPassword) => patch({ confirmPassword })}
            />
            <Banner text={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres; las contraseñas deben coincidir.`} />
            <Field label="Teléfono*" keyboardType="phone-pad" value={draft.phone} onChangeText={(phone) => patch({ phone })} />
            <ActionButton label="Continuar" onPress={next} />
          </>
        ) : null}
        {step === 1 ? (
          <>
            <View style={{ alignItems: "flex-start", gap: 8 }}>
              <Avatar
                name={draft.businessName || draft.ownerName || "N"}
                photoUrl={draft.photoUrl}
                recyclingKey="business-register"
              />
              <Text style={{ fontFamily: font.medium, color: rules.muted, fontSize: 13 }}>Foto (opcional)</Text>
              <ActionButton tone="outline" label={draft.photoUrl ? "Cambiar foto" : "Agregar foto"} onPress={pickPhoto} />
            </View>
            <Field label="Nombre del negocio*" value={draft.businessName} onChangeText={(businessName) => patch({ businessName })} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              {(["solo", "colaborativo"] as const).map((mode) => {
                const on = draft.mode === mode;
                return (
                  <Pressable
                    key={mode}
                    accessibilityRole="button"
                    onPress={() => patch({ mode })}
                    style={{
                      flex: 1,
                      borderRadius: rules.radius,
                      padding: 12,
                      backgroundColor: on ? rules.ink : rules.paper,
                      borderWidth: 1,
                      borderColor: on ? rules.ink : rules.line,
                      gap: 4,
                    }}>
                    <Text style={{ fontFamily: font.semibold, color: on ? rules.paper : rules.ink }}>
                      {mode === "solo" ? "Solo" : "Colaborativo"}
                    </Text>
                    <Text style={{ fontFamily: font.regular, fontSize: 12, color: on ? rules.paper : rules.muted }}>
                      {mode === "solo" ? "Vendes y supervisas" : "Solo supervisas"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <ActionButton label="Continuar" onPress={next} />
          </>
        ) : null}
        {step === 2 ? (
          <>
            <Field label="Nombre del puesto*" value={draft.stallName} onChangeText={(stallName) => patch({ stallName })} />
            <Field label="Calle" optional value={draft.street} onChangeText={(street) => patch({ street })} />
            <Field label="Colonia" optional value={draft.colony} onChangeText={(colony) => patch({ colony })} />
            <Field label="Municipio" optional value={draft.municipality} onChangeText={(municipality) => patch({ municipality })} />
            <Field label="Estado" optional value={draft.state} onChangeText={(state) => patch({ state })} />
            <Field label="Código postal" optional keyboardType="number-pad" value={draft.postalCode} onChangeText={(postalCode) => patch({ postalCode })} />
            <Field label="Referencia" optional value={draft.reference} onChangeText={(reference) => patch({ reference })} />
            <ActionButton label="Continuar" onPress={next} />
          </>
        ) : null}
        {step === 3 ? (
          <>
            <Banner text="MESA no toca tu dinero. Pey CoDi es tu cuenta. Puedes dejarlo vacío y cobrar en efectivo." />
            <Field label="API key de Pey" optional autoCapitalize="none" value={draft.apiKey} onChangeText={(apiKey) => patch({ apiKey })} />
            <Field label="Alias de la cuenta" optional value={draft.alias} onChangeText={(alias) => patch({ alias })} />
            <Field label="Titular" optional value={draft.holder} onChangeText={(holder) => patch({ holder })} />
            <Field label="CLABE" optional keyboardType="number-pad" value={draft.clabe} onChangeText={(clabe) => patch({ clabe })} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              {(["PERSON", "BUSINESS"] as const).map((entity) => {
                const on = draft.entity === entity;
                return (
                  <Pressable key={entity} accessibilityRole="button" onPress={() => patch({ entity })} style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: on ? rules.ink : rules.paper }}>
                    <Text style={{ fontFamily: font.semibold, color: on ? rules.paper : rules.ink }}>{entity === "PERSON" ? "Persona" : "Negocio"}</Text>
                  </Pressable>
                );
              })}
            </View>
            <ActionButton label="Crear negocio" onPress={create} />
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
