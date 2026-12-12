import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError, mesa } from "@/api/client";
import { useSession } from "@/auth/session";
import { PasswordField } from "@/ui/PasswordField";
import { ActionButton, Banner, Field, Screen } from "@/ui/ui";
import { color, fontFamily, space, type as typography } from "@/ui/theme";

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { signIn } = useSession();
  const params = useLocalSearchParams<{ razon?: string | string[] }>();
  const reason = Array.isArray(params.razon) ? params.razon[0] : params.razon;
  const sessionExpired = reason === "sesion";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function enter() {
    setError("");
    try {
      const auth = await mesa.login({ email: email.trim().toLowerCase(), password });
      await signIn(auth);
      router.replace(auth.user.role === "employee" ? "/vender" : "/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo entrar.");
    }
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: space[20],
          paddingTop: Math.max(insets.top, space[32]) + space[24],
          paddingBottom: Math.max(insets.bottom, space[24]),
          gap: space[16],
          maxWidth: 480,
          width: "100%",
          alignSelf: "center",
          flexGrow: 1,
        }}
        keyboardShouldPersistTaps="handled">
        <View style={{ gap: space[8], marginBottom: space[8] }}>
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fontFamily.bold,
              fontSize: 44,
              lineHeight: 48,
              color: color.ink,
              letterSpacing: -0.5,
            }}>
            MESA
          </Text>
          <Text style={[typography.body, { color: color.muted }]}>El puesto, en la mano.</Text>
        </View>

        {sessionExpired ? (
          <Banner text="Tu sesión venció. Entra de nuevo para continuar." />
        ) : null}
        {error ? <Banner tone="error" text={error} /> : null}

        <Field
          label="Correo"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          value={email}
          onChangeText={setEmail}
        />
        <PasswordField
          label="Contraseña"
          textContentType="password"
          autoComplete="password"
          value={password}
          onChangeText={setPassword}
        />

        <ActionButton label="Entrar" onPress={enter} />

        <View style={{ gap: space[4], marginTop: space[8] }}>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Crear negocio"
            onPress={() => router.push("/registro")}
            hitSlop={8}
            style={{ minHeight: 48, justifyContent: "center", paddingVertical: space[8] }}>
            <Text style={[typography.body, { color: color.ink, fontFamily: fontFamily.semibold }]}>
              Crear negocio
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Soy empleado"
            onPress={() => router.push("/empleado")}
            hitSlop={8}
            style={{ minHeight: 48, justifyContent: "center", paddingVertical: space[8] }}>
            <Text style={[typography.body, { color: color.ink, fontFamily: fontFamily.semibold }]}>
              Soy empleado
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}
