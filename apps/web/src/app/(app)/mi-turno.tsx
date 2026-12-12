import * as Clipboard from "expo-clipboard";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { AttendanceOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { attendanceStatusLabel, formatAttendanceTime } from "@/logic/attendanceLabel";
import { formatDayLabel } from "@/logic/dayLabel";
import { hapticSuccess } from "@/logic/haptics";
import { maskEmployeeCode } from "@/logic/maskSecret";
import { mxYmd } from "@/logic/salesPeriod";
import { rules } from "@/logic/rules";
import { Toast } from "@/ui/Toast";
import { ActionButton, Banner, Card, Muted, Screen, Title, font } from "@/ui/ui";

export default function MyShiftScreen() {
  const { profile, signOut } = useSession();
  const [items, setItems] = useState<AttendanceOut[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [coverageUrl, setCoverageUrl] = useState<string | null>(null);
  const [codeVisible, setCodeVisible] = useState(false);
  const timezone = profile?.business.timezone || "America/Mexico_City";

  const load = useCallback(() => {
    let alive = true;
    mesa
      .attendance()
      .then((response) => {
        if (!alive) return;
        const mine = profile?.employee?.id
          ? response.items.filter((item) => item.employee_id === profile.employee?.id)
          : response.items;
        setItems(mine);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudo cargar el turno.");
      });
    return () => {
      alive = false;
    };
  }, [profile]);

  useFocusEffect(load);

  async function checkIn() {
    setError("");
    try {
      // Siempre el día local México; evita el desfase UTC del servidor (F23 / B10).
      const row = await mesa.checkIn(mxYmd());
      setNotice(`Llegada registrada (${attendanceStatusLabel(row.status)}).`);
      const response = await mesa.attendance();
      setItems(
        profile?.employee?.id
          ? response.items.filter((item) => item.employee_id === profile.employee?.id)
          : response.items,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar la llegada.");
    }
  }

  async function respond(response: "yes" | "no" | "late") {
    setError("");
    try {
      const result = await mesa.respondAttendance(response, mxYmd());
      if ("coverage_url" in result && result.coverage_url) {
        setCoverageUrl(result.coverage_url);
        setNotice("Aviso listo para compartir por WhatsApp.");
      } else {
        setNotice(response === "yes" ? "Confirmaste que vas." : response === "late" ? "Marcaste retardo." : "Avisaste falta.");
      }
      const list = await mesa.attendance();
      setItems(
        profile?.employee?.id
          ? list.items.filter((item) => item.employee_id === profile.employee?.id)
          : list.items,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar la respuesta.");
    }
  }

  async function copyCode() {
    const code = profile?.employee?.code;
    if (!code) return;
    await Clipboard.setStringAsync(code);
    setNotice("Código copiado.");
    void hapticSuccess();
  }

  async function exit() {
    await signOut();
    router.replace("/login");
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Title>Mi Turno</Title>
        <View style={{ gap: 4 }}>
          <Muted>
            {`${profile?.employee?.full_name ?? "Empleado"} · código ${
              codeVisible
                ? profile?.employee?.code ?? ""
                : maskEmployeeCode(profile?.employee?.code ?? "")
            }`}
          </Muted>
          {profile?.employee?.code ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={codeVisible ? "Ocultar código" : "Mostrar código"}
                onPress={() => setCodeVisible((current) => !current)}
                style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={{ fontFamily: font.semibold, color: rules.ink }}>
                  {codeVisible ? "Ocultar código" : "Mostrar código"}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copiar código"
                onPress={() => void copyCode()}
                style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={{ fontFamily: font.semibold, color: rules.ink }}>Copiar</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
        {profile?.user.role === "employee" ? (
          <Muted>El día lo cierra el dueño en Ventas › Corte.</Muted>
        ) : null}
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}
        <ActionButton label="¿Ya llegaste? Registrar llegada" onPress={checkIn} />
        <Text style={{ fontFamily: font.medium, color: rules.muted }}>¿Mañana vas?</Text>
        <ActionButton label="Sí voy" onPress={() => respond("yes")} />
        <ActionButton tone="outline" label="Voy tarde" onPress={() => respond("late")} />
        <ActionButton tone="outline" label="No voy" onPress={() => respond("no")} />
        {coverageUrl ? (
          <ActionButton tone="codi" label="Abrir aviso en WhatsApp" onPress={() => Linking.openURL(coverageUrl)} />
        ) : null}
        {items.slice(0, 8).map((item) => (
          <Card key={item.id}>
            <Text style={{ fontFamily: font.semibold, color: rules.ink }}>
              {formatDayLabel(item.work_date)}
            </Text>
            <Muted>
              {`${attendanceStatusLabel(item.status)}${
                item.checked_in_at
                  ? ` · llegada ${formatAttendanceTime(item.checked_in_at, timezone)}`
                  : ""
              }`}
            </Muted>
          </Card>
        ))}
        <ActionButton tone="outline" label="Cerrar sesión" onPress={exit} />
      </ScrollView>
    </Screen>
  );
}
