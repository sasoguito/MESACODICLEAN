import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState, type ComponentProps } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type {
  CashCutOut,
  CreditOut,
  PeyOnboardingStatus,
  ReportSummaryOut,
  SaleOut,
  StallOut,
} from "@/api/types";
import { useSession } from "@/auth/session";
import { WeeklyCutsPanel } from "@/features/sales/WeeklyCutsPanel";
import { blockState } from "@/logic/blockState";
import { reportBoundsMatchMx } from "@/logic/dayLabel";
import { guideSteps } from "@/logic/guide";
import { hapticError } from "@/logic/haptics";
import { formatCents } from "@/logic/money";
import { lastSaleLine, latestActiveSale } from "@/logic/lastSale";
import { bestDay, byRecentDays } from "@/logic/salesAnalytics";
import { dayBoundsIso, lastDaysBounds, mxYmd } from "@/logic/salesPeriod";
import { homeTitle } from "@/logic/tabs";
import { pluralize } from "@/logic/text";
import { BarChart } from "@/ui/BarChart";
import { EmptyState } from "@/ui/EmptyState";
import { ErrorState } from "@/ui/ErrorState";
import { Money } from "@/ui/Money";
import { Pill } from "@/ui/Pill";
import { Skeleton } from "@/ui/Skeleton";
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
  const [pendingCreditsCents, setPendingCreditsCents] = useState(0);
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [saleYmds, setSaleYmds] = useState<string[]>([]);
  const [weekSales, setWeekSales] = useState<SaleOut[]>([]);
  const [lastSaleText, setLastSaleText] = useState("");
  const [chartsLoading, setChartsLoading] = useState(false);
  const [homeLoading, setHomeLoading] = useState(true);
  const [reportError, setReportError] = useState("");
  const [cutsError, setCutsError] = useState("");
  const [salesError, setSalesError] = useState("");
  const [reportReady, setReportReady] = useState(false);
  const [cutsReady, setCutsReady] = useState(false);
  const [salesReady, setSalesReady] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  /** Cuando el reporte del servidor no coincide con el día México, ocultamos utilidad. */
  const [utilityDeferred, setUtilityDeferred] = useState(false);

  const timezone = profile?.business.timezone || "America/Mexico_City";
  const weekChart = useMemo(() => byRecentDays(weekSales, timezone, 7), [weekSales, timezone]);
  const peak = useMemo(() => bestDay(weekSales, timezone), [weekSales, timezone]);

  const fetchHome = useCallback(async () => {
    const weekRange = lastDaysBounds(7);
    const monthRange = lastDaysBounds(28);
    const todayBounds = dayBoundsIso(mxYmd());
    setChartsLoading(true);
    setHomeLoading(true);
    setReportError("");
    setCutsError("");
    setSalesError("");

    const productsResult = await mesa.products().then(
      (items) => ({ ok: true as const, items }),
      (err: unknown) => ({ ok: false as const, err }),
    );
    const reportResult = await mesa.report().then(
      (summary) => ({ ok: true as const, summary }),
      (err: unknown) => ({ ok: false as const, err }),
    );
    const cutsResult = await mesa.cashCuts().then(
      (list) => ({ ok: true as const, list }),
      (err: unknown) => ({ ok: false as const, err }),
    );

    const [peyResult, stallsResult, creditsResult, weekResult, monthResult, todayResult] = await Promise.all([
      mesa.onboarding().then(
        (status) => ({ ok: true as const, status }),
        (err: unknown) => ({ ok: false as const, err }),
      ),
      mesa.stalls().then(
        (list) => ({ ok: true as const, list }),
        (err: unknown) => ({ ok: false as const, err }),
      ),
      mesa.credits("pending").then(
        (list: CreditOut[]) => ({ ok: true as const, list }),
        (err: unknown) => ({ ok: false as const, err }),
      ),
      mesa
        .salesPaged(undefined, {
          dateFrom: weekRange.fromIso,
          dateTo: weekRange.toIso,
          pageSize: 200,
          max: 2000,
        })
        .then(
          (list) => ({ ok: true as const, list }),
          (err: unknown) => ({ ok: false as const, err }),
        ),
      mesa
        .salesPaged(undefined, {
          dateFrom: monthRange.fromIso,
          dateTo: monthRange.toIso,
          pageSize: 200,
          max: 2000,
        })
        .then(
          (list) => ({ ok: true as const, list }),
          (err: unknown) => ({ ok: false as const, err }),
        ),
      mesa
        .salesPaged(undefined, {
          dateFrom: todayBounds.fromIso,
          dateTo: todayBounds.toIso,
          pageSize: 200,
          max: 2000,
        })
        .then(
          (list) => ({ ok: true as const, list }),
          (err: unknown) => ({ ok: false as const, err }),
        ),
    ]);

    if (productsResult.ok) {
      setProducts(productsResult.items.length);
    } else {
      throw productsResult.err instanceof Error
        ? productsResult.err
        : new Error("No se pudieron cargar los productos.");
    }

    const todaySales = todayResult.ok ? todayResult.list : [];
    if (todayResult.ok) {
      const latest = latestActiveSale(todaySales);
      setLastSaleText(latest ? lastSaleLine(latest, Date.now()) : "");
    } else {
      setLastSaleText("");
    }
    const salesLoadFailed = !todayResult.ok || !weekResult.ok || !monthResult.ok;
    if (salesLoadFailed) {
      const firstErr = !todayResult.ok
        ? todayResult.err
        : !weekResult.ok
          ? weekResult.err
          : (monthResult as { ok: false; err: unknown }).err;
      setSalesError(
        firstErr instanceof ApiError ? firstErr.message : "No se pudieron cargar las ventas.",
      );
      setSalesReady(true);
    } else {
      setSalesError("");
      setSalesReady(true);
    }

    if (reportResult.ok) {
      const summary = reportResult.summary;
      if (reportBoundsMatchMx(summary)) {
        setReport(summary);
        setUtilityDeferred(false);
        setReportReady(true);
        setReportError("");
      } else if (!todayResult.ok) {
        setReport(null);
        setUtilityDeferred(false);
        setReportReady(true);
        setReportError(
          todayResult.err instanceof ApiError
            ? todayResult.err.message
            : "No se pudieron cargar las ventas de hoy.",
        );
      } else {
        // Si el resumen no coincide con el día MX, rearmar desde /sales.
        let cash = 0;
        let codi = 0;
        let total = 0;
        let porConciliarCount = 0;
        for (const sale of todaySales) {
          total += sale.total_cents;
          const method = (sale.payment_method ?? "").toLowerCase();
          if (method.includes("codi")) codi += sale.total_cents;
          else if (method.includes("cash") || method.includes("efectivo") || method.includes("card")) {
            cash += sale.total_cents;
          }
          const status = sale.status.trim().toLowerCase();
          if (status.includes("conciliar") || status === "pending" || status === "pending_codi") {
            porConciliarCount += 1;
          }
        }
        setReport({
          ...summary,
          sales: {
            ...summary.sales,
            total_cents: total,
            sales_count: todaySales.length,
            cash_cents: cash,
            codi_cents: codi,
            por_conciliar_count: porConciliarCount,
          },
          start: todayBounds.fromIso,
          end: todayBounds.toIso,
          timezone: "America/Mexico_City",
        });
        setUtilityDeferred(true);
        setReportReady(true);
        setReportError("");
      }
    } else {
      setReport(null);
      setReportReady(true);
      setUtilityDeferred(false);
      setReportError(
        reportResult.err instanceof ApiError
          ? reportResult.err.message
          : "No se pudieron cargar las ventas de hoy.",
      );
    }

    if (creditsResult.ok) {
      setPendingCreditsCents(
        creditsResult.list.reduce((sum, credit) => sum + credit.amount_cents, 0),
      );
    } else {
      setPendingCreditsCents(0);
    }

    if (cutsResult.ok) {
      setCuts(cutsResult.list);
      setCutsReady(true);
      setCutsError("");
    } else {
      setCuts([]);
      setCutsReady(true);
      setCutsError(
        cutsResult.err instanceof ApiError
          ? cutsResult.err.message
          : "No se pudieron cargar los cortes.",
      );
    }

    setOnboarding(peyResult.ok ? peyResult.status : null);
    setStalls(stallsResult.ok ? stallsResult.list.filter((stall) => stall.is_active) : []);
    setWeekSales(weekResult.ok ? weekResult.list : []);
    setChartsLoading(false);
    setHomeLoading(false);
    const days = new Set<string>();
    if (monthResult.ok) {
      for (const sale of monthResult.list) {
        days.add(
          new Intl.DateTimeFormat("en-CA", {
            timeZone: timezone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(new Date(sale.created_at)),
        );
      }
    }
    setSaleYmds(Array.from(days));
  }, [timezone]);

  const load = useCallback(() => {
    let alive = true;
    setError("");
    void fetchHome()
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof ApiError ? err.message : "No se pudo cargar el inicio.");
        setHomeLoading(false);
        setReportReady(true);
        setCutsReady(true);
        setSalesReady(true);
        setReportError((current) => current || "No se pudieron cargar las ventas de hoy.");
        setSalesError((current) => current || "No se pudieron cargar las ventas.");
        setCutsError((current) => current || "No se pudieron cargar los cortes.");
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
      setHomeLoading(false);
      setReportReady(true);
      setCutsReady(true);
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
  const peyReady =
    profile.business.pey_status === "ready" ||
    profile.business.codi_ready === true ||
    (onboarding?.pey.codi_status || "").toUpperCase() === "ACTIVE";
  const salesCount = report?.sales.sales_count ?? 0;
  const porConciliar = report?.sales.por_conciliar_count ?? 0;
  const steps = guideSteps({ productCount: products, peyReady, salesCount });
  const showGuide = profile.business.mode !== "colaborativo";

  const todaySalesError = reportError || salesError;
  const salesBlock = blockState({
    loading: homeLoading && !(reportReady && salesReady),
    error: Boolean(todaySalesError),
    hasData: reportReady && salesReady,
    empty:
      reportReady &&
      salesReady &&
      !todaySalesError &&
      salesCount === 0 &&
      (report?.sales.total_cents ?? 0) === 0,
  });
  const cutsBlock = blockState({
    loading: homeLoading && !cutsReady,
    error: Boolean(cutsError),
    hasData: cutsReady,
    empty: cutsReady && !cutsError && cuts.length === 0,
  });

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

        {profile.business.mode === "colaborativo" && lastSaleText ? (
          <Text accessibilityLabel={lastSaleText} style={[typography.body, { color: color.muted }]}>
            {lastSaleText}
          </Text>
        ) : null}

        {profile.business.mode === "colaborativo" ? (
          <Card>
            <Text style={[typography.label, { fontFamily: fontFamily.semibold, marginBottom: space[8] }]}>
              Cortes por semana
            </Text>
            {cutsBlock === "loading" ? (
              <View style={{ gap: space[8] }} accessibilityLabel="Cargando cortes">
                <Skeleton height={20} />
                <Skeleton height={48} />
                <Skeleton height={48} />
              </View>
            ) : null}
            {cutsBlock === "error" ? (
              <ErrorState message={cutsError} onRetry={() => void onRefresh()} />
            ) : null}
            {cutsBlock === "empty" || cutsBlock === "ready" ? (
              <WeeklyCutsPanel
                cuts={cuts}
                stalls={stalls}
                timezone={profile.business.timezone || "America/Mexico_City"}
                saleYmds={saleYmds}
              />
            ) : null}
          </Card>
        ) : null}

        <Card>
          <Text style={[typography.caption, { color: color.muted }]}>Ventas de hoy</Text>
          {salesBlock === "loading" ? (
            <View style={{ gap: space[8] }} accessibilityLabel="Cargando ventas de hoy">
              <Skeleton height={44} width="60%" />
              <Skeleton height={16} width="30%" />
              <View style={{ flexDirection: "row", gap: space[12], marginTop: space[8] }}>
                <Skeleton height={28} style={{ flex: 1 }} />
                <Skeleton height={28} style={{ flex: 1 }} />
                <Skeleton height={28} style={{ flex: 1 }} />
              </View>
            </View>
          ) : null}
          {salesBlock === "error" ? (
            <ErrorState message={todaySalesError} onRetry={() => void onRefresh()} />
          ) : null}
          {salesBlock === "empty" ? (
            <EmptyState title="Sin ventas hoy" message="Cuando cobres, verás el total aquí." />
          ) : null}
          {salesBlock === "ready" && report ? (
            <>
              <Money cents={report.sales.total_cents} size="display" />
              <Text style={[typography.caption, { color: color.muted }]}>
                Hoy: {salesCount} {pluralize(salesCount, "venta", "ventas")}
              </Text>
              <View style={{ flexDirection: "row", gap: space[12], marginTop: space[8] }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={typography.caption}>Efectivo</Text>
                  <Money cents={report.sales.cash_cents} size="label" />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={typography.caption}>CoDi</Text>
                  <Money cents={report.sales.codi_cents} size="label" />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={typography.caption}>Fiados por cobrar</Text>
                  <Money cents={pendingCreditsCents} size="label" />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={typography.caption}>Utilidad</Text>
                  {utilityDeferred ? (
                    <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>—</Text>
                  ) : (
                    <Money cents={report.utility_cents} size="label" />
                  )}
                </View>
              </View>
              {utilityDeferred ? (
                <Text style={[typography.caption, { color: color.muted, marginTop: space[8] }]}>
                  Se actualiza al cambiar el día del servidor
                </Text>
              ) : null}
            </>
          ) : null}
        </Card>

        <Card>
          <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>Tu mejor día</Text>
          <Text style={[typography.caption, { color: color.muted }]}>
            {peak
              ? `${peak.label} · ${formatCents(peak.value)} (últimos 7 días)`
              : "Últimos 7 días"}
          </Text>
          <BarChart
            data={weekChart}
            format={formatCents}
            height={120}
            loading={chartsLoading}
            accessibilityLabel={
              peak ? `Mejor día: ${peak.label}, ${formatCents(peak.value)}` : "Ventas de la semana"
            }
          />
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
                {porConciliar} {pluralize(porConciliar, "venta por conciliar", "ventas por conciliar")}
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
