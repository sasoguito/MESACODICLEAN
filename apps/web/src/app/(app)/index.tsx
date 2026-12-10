import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useState, type ComponentProps } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { CashCutOut, PeyOnboardingStatus, ReportSummaryOut, SaleOut, StallOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { WeeklyCutsPanel } from "@/features/sales/WeeklyCutsPanel";
import { guideSteps } from "@/logic/guide";
import { hapticError } from "@/logic/haptics";
import { lastDaysBounds } from "@/logic/salesPeriod";
import { homeTitle } from "@/logic/tabs";
import { ErrorState } from "@/ui/ErrorState";
import { Money } from "@/ui/Money";
import { Pill } from "@/ui/Pill";
import { Banner, Card, Screen, Title } from "@/ui/ui";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

type Shortcut = {
  label: string;
  href: Href;
  icon: ComponentProps<typeof Ionicons>["name"];
};

const SHORTCUTS: Shortcut[] = [
  { label: "Ventas", href: "/ventas", icon: "receipt-outline" },
  { label: "Pey", href: "/pey" as Href, icon: "card-outline" },
  { label: "WhatsApp", href: "/whatsapp" as Href, icon: "logo-whatsapp" },
  { label: "Empleados", href: "/empleados", icon: "people-outline" },
];

export default function HomeScreen() {
  const { profile } = useSession();
  const [products, setProducts] = useState(0);
  const [report, setReport] = useState<ReportSummaryOut | null>(null);
  const [onboarding, setOnboarding] = useState<PeyOnboardingStatus | null>(null);
  const [cuts, setCuts] = useState<CashCutOut[]>([]);
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [saleYmds, setSaleYmds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const fetchHome = useCallback(async () => {
    const range = lastDaysBounds(28);
    const [items, summary, peyStatus, cutList, stallList, sales] = await Promise.all([
      mesa.products(),
      mesa.report(),
      mesa.onboarding().catch(() => null),
      mesa.cashCuts().catch(() => [] as CashCutOut[]),
      mesa.stalls().catch(() => [] as StallOut[]),
      mesa
        .sales(undefined, { dateFrom: range.fromIso, dateTo: range.toIso, limit: 500 })
        .catch(() => [] as SaleOut[]),
    ]);
    setProducts(items.length);
    setReport(summary);
    setOnboarding(peyStatus);
    setCuts(cutList);
    setStalls(stallList.filter((stall) => stall.is_active));
    const tz = "America/Mexico_City";
    const days = new Set<string>();
    for (const sale of sales) {
      days.add(
        new Intl.DateTimeFormat("en-CA", {
          timeZone: tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(sale.created_at)),
      );
    }
    setSaleYmds(Array.from(days));
  }, []);

  const load = useCallback(() => {
    let alive = true;
    setError("");
    void fetchHome()
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof ApiError ? err.message : "No se pudo cargar el inicio.");
        void hapticError();
      })
      .finally(() => {
        if (alive) setRefreshing(false);
      });
    return () => {
      alive = false;
    };
  }, [fetchHome]);

  useFocusEffect(load);

  async function onRefresh() {
    setRefreshing(true);
    setError("");
    try {
      await fetchHome();
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : "No se pudo cargar el inicio.");
      void hapticError();
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (profile?.user.role === "employee") router.replace("/vender");
  }, [profile?.user.role]);

  if (!profile) return null;
  if (profile.user.role === "employee") return null;

  const title = homeTitle(profile.user.role, profile.business.mode);
  const modeLabel = profile.business.mode === "colaborativo" ? "Colaborativo" : "Solo";
  const peyReady = Boolean(onboarding?.pey.linked || onboarding?.pey.clabe_configured);
  const salesCount = report?.sales.sales_count ?? 0;
  const porConciliar = report?.sales.por_conciliar_count ?? 0;
  const steps = guideSteps({ productCount: products, peyReady, salesCount });
  const showGuide = profile.business.mode !== "colaborativo";

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: space[20], gap: space[16] }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}>
        <View style={{ gap: space[8] }}>
          <Title>{title}</Title>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[8] }}>
            <Text style={[typography.h2]}>{profile.business.name}</Text>
            <Pill label={modeLabel} tone={modeLabel === "Colaborativo" ? "codi" : "neutral"} />
          </View>
          <Text style={[typography.body, { color: color.muted }]}>
            Hola, {profile.business.owner_name.split(" ")[0]}
          </Text>
        </View>

        {error ? <ErrorState message={error} onRetry={() => void onRefresh()} /> : null}

        {profile.business.mode === "colaborativo" ? (
          <Banner text="En Colaborativo supervisas. Quien vende es el empleado con su código." />
        ) : null}

        {profile.business.mode === "colaborativo" ? (
          <Card>
            <Text style={[typography.label, { fontFamily: fontFamily.semibold, marginBottom: space[8] }]}>
              Cortes por semana
            </Text>
            <WeeklyCutsPanel
              cuts={cuts}
              stalls={stalls}
              timezone={profile.business.timezone || "America/Mexico_City"}
              saleYmds={saleYmds}
            />
          </Card>
        ) : null}

        <Card>
          <Text style={[typography.caption, { color: color.muted }]}>Ventas de hoy</Text>
          <Money cents={report?.sales.total_cents ?? 0} size="display" />
          <Text style={[typography.caption, { color: color.muted }]}>
            {salesCount} {salesCount === 1 ? "venta" : "ventas"}
          </Text>
          <View style={{ flexDirection: "row", gap: space[12], marginTop: space[8] }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={typography.caption}>Efectivo</Text>
              <Money cents={report?.sales.cash_cents ?? 0} size="label" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={typography.caption}>CoDi</Text>
              <Money cents={report?.sales.codi_cents ?? 0} size="label" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={typography.caption}>Utilidad</Text>
              <Money cents={report?.utility_cents ?? 0} size="label" />
            </View>
          </View>
        </Card>

        {porConciliar > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${porConciliar} por conciliar, ir a Ventas`}
            onPress={() => router.push("/ventas")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: space[12],
              padding: space[12],
              borderRadius: radius.card,
              backgroundColor: color.warnSoft,
            }}>
            <Ionicons name="alert-circle" size={22} color={color.warn} />
            <View style={{ flex: 1 }}>
              <Text style={[typography.label, { color: color.warn }]}>
                {porConciliar} {porConciliar === 1 ? "venta por conciliar" : "ventas por conciliar"}
              </Text>
              <Text style={[typography.caption, { color: color.warn }]}>Revisar en Ventas</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={color.warn} />
          </Pressable>
        ) : null}

        {showGuide ? (
          <Card>
            <Text style={[typography.label, { marginBottom: space[4] }]}>Guía de inicio</Text>
            {steps.map((step, index) => (
              <Pressable
                key={step.key}
                accessibilityRole="button"
                accessibilityLabel={`${step.title}${step.done ? ", listo" : ""}`}
                onPress={() =>
                  router.push(step.href === "/productos" ? "/productos?nuevo=1" : (step.href as Href))
                }
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: space[12],
                  paddingVertical: space[12],
                  borderTopWidth: index === 0 ? 0 : 1,
                  borderTopColor: color.line,
                }}>
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: radius.pill,
                    backgroundColor: step.done ? color.okSoft : color.surface,
                    alignItems: "center",
                    justifyContent: "center",
                  }}>
                  {step.done ? (
                    <Ionicons name="checkmark" size={16} color={color.ok} />
                  ) : (
                    <Text style={[typography.caption, { color: color.muted }]}>{index + 1}</Text>
                  )}
                </View>
                <Text
                  style={[
                    typography.body,
                    {
                      flex: 1,
                      color: step.done ? color.muted : color.ink,
                      textDecorationLine: step.done ? "line-through" : "none",
                    },
                  ]}>
                  {step.title}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={color.muted} />
              </Pressable>
            ))}
          </Card>
        ) : null}

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[12] }}>
          {SHORTCUTS.map((item) => (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={() => router.push(item.href)}
              style={{
                width: "47%",
                flexGrow: 1,
                minHeight: 96,
                padding: space[16],
                borderRadius: radius.card,
                borderWidth: 1,
                borderColor: color.line,
                backgroundColor: color.bg,
                gap: space[8],
                justifyContent: "center",
              }}>
              <Ionicons name={item.icon} size={24} color={color.ink} />
              <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}
