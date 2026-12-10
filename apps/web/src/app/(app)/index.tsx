import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { ReportSummaryOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { canSell, guideCta } from "@/logic/guide";
import { formatCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { homeTitle } from "@/logic/tabs";
import { ActionButton, Banner, Card, Screen, Title, font } from "@/ui/ui";

export default function HomeScreen() {
  const { profile } = useSession();
  const [products, setProducts] = useState(0);
  const [report, setReport] = useState<ReportSummaryOut | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    let alive = true;
    setError("");
    Promise.all([mesa.products(), mesa.report()])
      .then(([items, summary]) => {
        if (!alive) return;
        setProducts(items.length);
        setReport(summary);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof ApiError ? err.message : "No se pudo cargar el inicio.");
      });
    return () => {
      alive = false;
    };
  }, []);

  useFocusEffect(load);

  useEffect(() => {
    if (profile?.user.role === "employee") router.replace("/vender");
  }, [profile?.user.role]);

  if (!profile) return null;
  if (profile.user.role === "employee") return null;

  const sells = canSell(profile.user.role, profile.business.mode, profile.employee?.can_sell ?? true);
  const guide = guideCta(products);
  const name = profile.business.owner_name;
  const title = homeTitle(profile.user.role, profile.business.mode);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Title>{title}</Title>
        <Text style={{ fontFamily: font.medium, color: rules.muted }}>
          Hola, {name.split(" ")[0]} · {profile.business.mode === "colaborativo" ? "Colaborativo" : "Solo"} ·{" "}
          {profile.business.name}
        </Text>
        {error ? <Banner tone="error" text={error} /> : null}
        {profile.business.mode !== "colaborativo" ? (
          <Card>
            <Text style={{ fontFamily: font.medium, color: rules.muted }}>Guía</Text>
            <Text style={{ fontFamily: font.semibold, fontSize: 16, color: rules.ink }}>
              {products === 0 ? "Todavía no hay productos." : "Ya puedes cobrar en el puesto."}
            </Text>
            <ActionButton
              label={guide.label}
              onPress={() => router.push(guide.href === "/productos" ? "/productos?nuevo=1" : "/vender")}
            />
          </Card>
        ) : (
          <Banner text="En Colaborativo supervisas. Quien vende es el empleado con su código." />
        )}
        <Card>
          <Text style={{ fontFamily: font.medium, color: rules.muted }}>Hoy</Text>
          <Text style={{ fontFamily: font.bold, fontSize: 36, color: rules.ink }}>
            {formatCents(report?.sales.total_cents ?? 0)}
          </Text>
          <Text style={{ fontFamily: font.regular, color: rules.muted }}>
            {report?.sales.sales_count ?? 0} ventas · efectivo {formatCents(report?.sales.cash_cents ?? 0)} · CoDi{" "}
            {formatCents(report?.sales.codi_cents ?? 0)}
          </Text>
          <Text style={{ fontFamily: font.regular, color: rules.muted }}>
            Utilidad {formatCents(report?.utility_cents ?? 0)}
          </Text>
        </Card>
        {!sells ? <Banner text="Vender responde 403 al dueño colaborativo." /> : null}
        <View style={{ gap: 10 }}>
          {profile.business.mode === "colaborativo" ? (
            <ActionButton tone="outline" label="Empleados" onPress={() => router.push("/empleados")} />
          ) : null}
          <ActionButton tone="outline" label="Ver ventas" onPress={() => router.push("/ventas")} />
          <ActionButton tone="outline" label="Asistente Pey" onPress={() => router.push("/pey" as Href)} />
          <ActionButton tone="outline" label="WhatsApp" onPress={() => router.push("/whatsapp" as Href)} />
        </View>
      </ScrollView>
    </Screen>
  );
}
