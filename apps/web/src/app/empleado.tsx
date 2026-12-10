import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError, mesa } from "@/api/client";
import { useSession } from "@/auth/session";
import { formatEmployeeCodeInput, isEmployeeCodeShape } from "@/logic/employeeCode";
import { ActionButton, BackButton, Banner, Field, Screen, Title } from "@/ui/ui";
import { color, fontFamily, space, type as typography } from "@/ui/theme";

export default function EmployeeLoginScreen() {
  const insets = useSafeAreaInsets();
  const { signIn } = useSession();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  async function enter() {
    setError("");
    const clean = formatEmployeeCodeInput(code);
    if (!isEmployeeCodeShape(clean)) {
      setError("Usa el formato MESA-APODO-XXXX que te compartió el dueño.");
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
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: space[20],
          paddingTop: Math.max(insets.top, space[16]),
          paddingBottom: Math.max(insets.bottom, space[24]),
          gap: space[16],
          maxWidth: 480,
          width: "100%",
          alignSelf: "center",
        }}
        keyboardShouldPersistTaps="handled">
        <BackButton fallback="/login" />
        <View style={{ gap: space[8] }}>
          <Title>Código de empleado</Title>
          <Text style={[typography.body, { color: color.muted }]}>
            Entras directo a Vender. Formato{" "}
            <Text style={{ fontFamily: fontFamily.semibold }}>MESA-APODO-XXXX</Text>.
          </Text>
        </View>
        <Banner text="MESA no toca el dinero. El cobro CoDi llega a la cuenta del negocio." />
        {error ? <Banner tone="error" text={error} /> : null}
        <Field
          label="Código"
          value={code}
          onChangeText={(value) => setCode(formatEmployeeCodeInput(value))}
          placeholder="MESA-APODO-XXXX"
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          textContentType="oneTimeCode"
          keyboardType="default"
          autoFocus
          onSubmitEditing={() => void enter()}
          returnKeyType="go"
        />
        <ActionButton label="Entrar a vender" onPress={enter} />
      </ScrollView>
    </Screen>
  );
}
