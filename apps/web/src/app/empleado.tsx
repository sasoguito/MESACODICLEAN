import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import { useSession } from "@/auth/session";
import { ActionButton, BackButton, Banner, Field, Screen, Title } from "@/ui/ui";

export default function EmployeeLoginScreen() {
  const { signIn } = useSession();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  async function enter() {
    setError("");
    const clean = code.replace(/\s/g, "").toUpperCase();
    if (clean.length < 5) {
      setError("El código tiene al menos 5 caracteres.");
      return;
    }
    try {
      const auth = await mesa.employeeLogin(clean);
      await signIn(auth);
      router.replace("/vender");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo entrar.");
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, maxWidth: 480, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
        <BackButton fallback="/login" />
        <Title>Código de empleado</Title>
        <Banner text="Entras directo a Vender. MESA no toca el dinero." />
        {error ? <Banner tone="error" text={error} /> : null}
        <Field label="Código" autoCapitalize="characters" value={code} onChangeText={setCode} />
        <ActionButton label="Entrar a vender" onPress={enter} />
        <View />
      </ScrollView>
    </Screen>
  );
}
