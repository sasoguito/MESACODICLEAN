import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError, mesa } from "@/api/client";
import { COPY } from "@/api/errorCopy";
import { useSession } from "@/auth/session";
import { formatEmployeeCodeInput, isEmployeeCodeShape } from "@/logic/employeeCode";
import { hasOwnerSession, ownerSessionOverwriteCopy } from "@/logic/employeeLoginGuard";
import { ActionButton, BackButton, Banner, Field, Screen, Title } from "@/ui/ui";
import { color, fontFamily, space, type as typography } from "@/ui/theme";

const EMPLOYEE_CODE_ERROR_CODES = new Set([
  "EMPLOYEE_NOT_FOUND",
  "INVALID_CODE",
  "CODIGO_INVALIDO",
  "EMPLOYEE_CODE_INVALID",
  "NOT_FOUND",
]);

const EMPLOYEE_CODE_ERROR =
  COPY.EMPLOYEE_NOT_FOUND ??
  "Código no reconocido. Pídele al dueño tu código personal de empleado (ej. MESA-NOMBRE-1234).";

export default function EmployeeLoginScreen() {
  const insets = useSafeAreaInsets();
  const { profile, signIn, signOut } = useSession();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const ownerActive = hasOwnerSession(profile);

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
      if (err instanceof ApiError) {
        if (err.status === 404 || EMPLOYEE_CODE_ERROR_CODES.has(err.code)) {
          setError(EMPLOYEE_CODE_ERROR);
        } else {
          setError(err.message);
        }
      } else {
        setError("No se pudo entrar.");
      }
    }
  }

  async function closeOwnerSession() {
    setError("");
    try {
      await signOut();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cerrar la sesión de dueño.");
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
        {ownerActive ? (
          <>
            <Banner text={ownerSessionOverwriteCopy()} />
            <ActionButton
              tone="outline"
              label="Cerrar sesión de dueño"
              onPress={() => void closeOwnerSession()}
            />
          </>
        ) : null}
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
