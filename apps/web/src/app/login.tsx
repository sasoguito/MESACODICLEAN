import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import { useSession } from "@/auth/session";
import { rules } from "@/logic/rules";
import { ActionButton, Banner, Field, Screen, font } from "@/ui/ui";

export default function LoginScreen() {
  const { signIn } = useSession();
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
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 72, gap: 16, maxWidth: 480, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontFamily: font.bold, fontSize: 40, color: rules.ink }}>MESA</Text>
        <Text style={{ fontFamily: font.regular, fontSize: 16, color: rules.muted }}>El puesto, en la mano.</Text>
        {error ? <Banner tone="error" text={error} /> : null}
        <Field label="Correo" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <Field label="Contraseña" secureTextEntry value={password} onChangeText={setPassword} />
        <ActionButton label="Entrar" onPress={enter} />
        <Pressable accessibilityRole="button" onPress={() => router.push("/registro")} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ fontFamily: font.semibold, fontSize: 16, color: rules.ink }}>Crear negocio</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.push("/empleado")} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ fontFamily: font.semibold, fontSize: 16, color: rules.ink }}>Soy empleado</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}
