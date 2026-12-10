import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { ReportSummaryOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { canSell, guideCta } from "@/logic/guide";
import { formatCents } from "@/logic/money";
import { rules } from "@/logic/rules";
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

  if (!profile) return null;
  const sells = canSell(profile.user.role, profile.business.mode, profile.employee?.can_sell ?? true);
  const guide = guideCta(products);
  const name = profile.employee?.full_name || profile.business.owner_name;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Title>{`Hola, ${name.split(" ")[0]}`}</Title>
        <Text style={{ fontFamily: font.medium, color: rules.muted }}>
          {profile.business.mode === "colaborativo" ? "Modo Colaborativo" : "Modo Solo"} · {profile.business.name}
        </Text>
        {error ? <Banner tone="error" text={error} /> : null}
        {profile.user.role === "owner" ? (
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
          <Card>
            <Text style={{ fontFamily: font.semibold, fontSize: 16, color: rules.ink }}>Estás en caja.</Text>
            <ActionButton label="Abrir vender" onPress={() => router.push("/vender")} />
          </Card>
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
        </Card>
        {!sells ? (
          <Banner text="En Colaborativo el dueño supervisa. Quien vende es el empleado con su código." />
        ) : null}
        {profile.user.role === "owner" ? (
          <View style={{ gap: 10 }}>
            <ActionButton tone="outline" label="Empleados" onPress={() => router.push("/empleados")} />
            <ActionButton tone="outline" label="Ver ventas" onPress={() => router.push("/ventas")} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
