import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import {
  WASTE_REASONS,
  type CashCutOut,
  type CashCutPreviewOut,
  type CreditOut,
  type ExpenseOut,
  type ProductOut,
  type ReportSummaryOut,
  type SaleOut,
  type StallOut,
} from "@/api/types";
import { useSession } from "@/auth/session";
import { hapticError, hapticSuccess } from "@/logic/haptics";
import { formatCents, isDayOpen, pesosToCents } from "@/logic/money";
import {
  bestDay,
  byHour,
  byStall,
  byWeekday,
} from "@/logic/salesAnalytics";
import { corteExpectedBreakdown } from "@/logic/corteBreakdown";
import {
  formatSaleTime,
  creditStatusLabel,
  isFiadoSale,
  isCreditPending,
  isPorConciliar,
  lastDaysBounds,
  matchesSalesListFilter,
  paymentMethodIcon,
  paymentMethodLabel,
  corteCodiSummaryFromTransactions,
  resolveCorteCodiTotals,
  saleStatusLabel,
  salesHeaderTotals,
  salesPeriodBounds,
  type SalesListFilter,
  type SalesPeriod,
} from "@/logic/salesPeriod";
import {
  CORTE_CASH_LABEL,
  CORTE_CODI_LABEL,
  CORTE_UNRECONCILED_LABEL,
} from "@/logic/salesLabels";
import { WeeklyCutsPanel } from "@/features/sales/WeeklyCutsPanel";
import { cutReasonRequired, validateCutReason } from "@/logic/cutReason";
import { pluralize } from "@/logic/text";
import { loadWhatsAppPrefs, waMeUrl } from "@/logic/whatsappPrefs";
import { BarChart } from "@/ui/BarChart";
import { EmptyState } from "@/ui/EmptyState";
import { ErrorState } from "@/ui/ErrorState";
import { Money } from "@/ui/Money";
import { Pill } from "@/ui/Pill";
import { Sheet } from "@/ui/Sheet";
import { SkeletonList } from "@/ui/SkeletonList";
import { Toast } from "@/ui/Toast";
import { ActionButton, Banner, Card, Field, Screen, Segments, Title } from "@/ui/ui";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

type Segment = "ventas" | "fiados" | "merma" | "corte" | "reportes" | "gastos";

const salesPeriodOptions: { id: SalesPeriod; label: string }[] = [
  { id: "hoy", label: "Hoy" },
  { id: "7dias", label: "Últimos 7 días" },
  { id: "30dias", label: "Últimos 30 días" },
];

export default function SalesScreen() {
  const { profile } = useSession();
  const [segment, setSegment] = useState<Segment>("ventas");
  const [period, setPeriod] = useState<SalesPeriod>("hoy");
  const [listFilter, setListFilter] = useState<SalesListFilter>("todas");
  const [detailSale, setDetailSale] = useState<SaleOut | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [stallId, setStallId] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [sales, setSales] = useState<SaleOut[]>([]);
  const [credits, setCredits] = useState<CreditOut[]>([]);
  const [expenses, setExpenses] = useState<ExpenseOut[]>([]);
  const [cuts, setCuts] = useState<CashCutOut[]>([]);
  const [cutHistorySales, setCutHistorySales] = useState<SaleOut[]>([]);
  const [summary, setSummary] = useState<ReportSummaryOut | null>(null);
  const [cutPreview, setCutPreview] = useState<CashCutPreviewOut | null>(null);
  const [cutSalesSummary, setCutSalesSummary] = useState<
    ReturnType<typeof corteCodiSummaryFromTransactions> | null
  >(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [customer, setCustomer] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [productId, setProductId] = useState<string | null>(null);
  const [wasteQty, setWasteQty] = useState("1");
  const [reason, setReason] = useState<(typeof WASTE_REASONS)[number]["id"]>("roto");
  const [counted, setCounted] = useState("");
  const [cutReasonNote, setCutReasonNote] = useState("");
  const [concept, setConcept] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [reportText, setReportText] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [chartSales, setChartSales] = useState<SaleOut[]>([]);
  const [chartsLoading, setChartsLoading] = useState(false);

  const bounds = useMemo(() => salesPeriodBounds(period), [period]);
  const timezone = profile?.business.timezone || "America/Mexico_City";
  const stallNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const stall of stalls) map[stall.id] = stall.name;
    return map;
  }, [stalls]);

  const weekdayChart = useMemo(() => byWeekday(chartSales, timezone), [chartSales, timezone]);
  const hourChart = useMemo(() => byHour(chartSales, timezone), [chartSales, timezone]);
  const stallChart = useMemo(() => byStall(chartSales, stallNames), [chartSales, stallNames]);
  const best = useMemo(() => bestDay(chartSales, timezone), [chartSales, timezone]);
  const cutHistoryDays = useMemo(
    () =>
      Array.from(
        new Set(
          cutHistorySales.map((sale) =>
            new Intl.DateTimeFormat("en-CA", {
              timeZone: timezone,
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }).format(new Date(sale.created_at)),
          ),
        ),
      ),
    [cutHistorySales, timezone],
  );

  const fetchLists = useCallback(async () => {
    setDue((current) => current || new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    const range = salesPeriodBounds(period);
    const cutHistoryRange = lastDaysBounds(28);
    setChartsLoading(true);
    const [
      stallList,
      productList,
      saleList,
      creditList,
      expenseList,
      cutList,
      periodSummary,
      chartList,
      cutHistorySales,
    ] =
      await Promise.all([
        mesa.stalls(),
        mesa.products(),
        mesa.sales(undefined, { dateFrom: range.fromIso, dateTo: range.toIso, limit: 200 }),
        mesa.credits(),
        mesa.expenses(),
        mesa.cashCuts(),
        mesa.report(
          range.reportPeriod,
          range.reportPeriod === "custom"
            ? { dateFrom: range.fromDate, dateTo: range.toDate }
            : undefined,
        ),
        mesa.salesPaged(undefined, {
          dateFrom: range.fromIso,
          dateTo: range.toIso,
          pageSize: 200,
          max: 2000,
        }),
        mesa.salesPaged(undefined, {
          dateFrom: cutHistoryRange.fromIso,
          dateTo: cutHistoryRange.toIso,
          pageSize: 200,
          max: 2000,
        }),
      ]);
    const active = stallList.filter((stall) => stall.is_active);
    setStalls(active);
    const resolvedStallId =
      stallId ?? profile?.employee?.default_stall_id ?? active[0]?.id ?? null;
    setStallId((current) => current ?? resolvedStallId);
    setProducts(productList);
    setProductId((current) => current ?? productList[0]?.id ?? null);
    setSales(saleList);
    setCredits(creditList);
    setExpenses(expenseList);
    setCuts(cutList);
    setCutHistorySales(cutHistorySales);
    setSummary(periodSummary);
    setChartSales(chartList);
    setChartsLoading(false);
    {
      const pendingCount = periodSummary.sales.por_conciliar_count ?? 0;
      const pendingCents = periodSummary.sales.por_conciliar_cents ?? 0;
      const pendingNote =
        pendingCount > 0
          ? ` Aparte: ${pendingCount} por conciliar (${formatCents(pendingCents)}).`
          : " Sin ventas por conciliar en este periodo.";
      setReportText(
        `Periodo ${range.label}: ${formatCents(periodSummary.sales.total_cents)} en ${periodSummary.sales.sales_count} ventas. Gastos ${formatCents(periodSummary.expenses.total_cents)}. Merma ${periodSummary.waste.units} pzas. Ventas netas ${formatCents(periodSummary.utility_cents)}.${pendingNote}`,
      );
    }
    if (resolvedStallId) {
      try {
        const sessions = await mesa.sessions(resolvedStallId);
        const open = sessions.find(isDayOpen);
        if (open) {
          const [preview, sessionSales] = await Promise.all([
            mesa.cashCutPreview(open.id).catch(() => null),
            mesa
              .salesPaged(undefined, { daySessionId: open.id, pageSize: 200, max: 2000 })
              .catch(() => null),
          ]);
          setCutPreview(preview);
          setCutSalesSummary(
            sessionSales ? corteCodiSummaryFromTransactions(sessionSales) : null,
          );
        } else {
          setCutPreview(null);
          setCutSalesSummary(null);
        }
      } catch {
        setCutPreview(null);
        setCutSalesSummary(null);
      }
    } else {
      setCutPreview(null);
      setCutSalesSummary(null);
    }
  }, [period, profile?.employee?.default_stall_id, stallId]);

  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    setError("");
    setSummary(null);
    setReportText("");
    setSales([]);
    setChartSales([]);
    void fetchLists()
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof ApiError ? err.message : "No se pudieron cargar las ventas.");
        void hapticError();
      })
      .finally(() => {
        if (!alive) return;
        setLoading(false);
        setRefreshing(false);
      });
    return () => {
      alive = false;
    };
  }, [fetchLists]);

  useFocusEffect(load);

  async function onRefresh() {
    setRefreshing(true);
    setError("");
    try {
      await fetchLists();
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : "No se pudieron cargar las ventas.");
      void hapticError();
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }

  const countedCents = pesosToCents(counted);
  const expectedCash = cutPreview?.expected_cash_cents ?? 0;
  const codiTotals = resolveCorteCodiTotals(cutPreview, cutSalesSummary);
  const expectedCodi = codiTotals.codi_cents;
  const porConciliarCents = codiTotals.por_conciliar_cents;
  const corteBreakdown = corteExpectedBreakdown(
    cutPreview?.opening_cash_cents ?? 0,
    cutPreview?.today_cash_cents ?? 0,
    cutPreview?.prior_cash_cents ?? 0,
    expectedCash,
  );
  const pendingCreditsCents = useMemo(
    () =>
      credits.reduce(
        (sum, credit) => sum + (isCreditPending(credit.status) ? credit.amount_cents : 0),
        0,
      ),
    [credits],
  );
  const visibleSales = useMemo(
    () => sales.filter((sale) => matchesSalesListFilter(sale, listFilter)),
    [sales, listFilter],
  );
  const visibleTotals = useMemo(
    () => salesHeaderTotals(sales, listFilter),
    [sales, listFilter],
  );
  const differenceCents = countedCents === null ? null : countedCents - expectedCash;

  async function openSaleDetail(sale: SaleOut) {
    setDetailLoading(true);
    setDetailSale(sale);
    try {
      const full = await mesa.getSale(sale.id);
      setDetailSale(full);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cargar el detalle.");
    } finally {
      setDetailLoading(false);
    }
  }

  async function createCredit() {
    const cents = pesosToCents(amount);
    if (customer.trim().length < 2) return setError("Escribe el nombre de quien queda a deber.");
    if (cents === null || cents < 1) return setError("Escribe el monto.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return setError("La fecha es AAAA-MM-DD.");
    setError("");
    try {
      const created = await mesa.createCredit({
        customer_name: customer.trim(),
        amount_cents: cents,
        due_date: due,
        stall_id: stallId,
      });
      setCredits(await mesa.credits());
      setNotice(`Fiado de ${created.customer_name} registrado.`);
      setCustomer("");
      setAmount("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo anotar el fiado.");
    }
  }

  async function pay(id: string, paymentMethod: "cash" | "codi" = "cash") {
    setError("");
    try {
      const paid = await mesa.payCredit(id, {
        payment_method: paymentMethod,
        idempotency_key: `pay-${id}-${paymentMethod}`,
      });
      setCredits(await mesa.credits());
      setNotice(`${paid.customer_name} quedó en ${paid.status}.`);
      if (stallId) {
        const sessions = await mesa.sessions(stallId).catch(() => []);
        const open = sessions.find(isDayOpen);
        if (open) {
          setCutPreview(await mesa.cashCutPreview(open.id).catch(() => cutPreview));
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo marcar el pago.");
    }
  }

  async function registerWaste() {
    if (!stallId || !productId) return setError("Elige puesto y producto.");
    const quantity = Number(wasteQty);
    if (!Number.isInteger(quantity) || quantity < 1) return setError("La cantidad no es válida.");
    setError("");
    try {
      const result = await mesa.waste({ stall_id: stallId, product_id: productId, quantity, reason });
      setNotice(`Merma registrada. Quedan ${result.stock.quantity}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar la merma.");
    }
  }

  async function closeDay() {
    if (!stallId) return setError("No hay puesto.");
    const cents = pesosToCents(counted);
    if (cents === null) return setError("Escribe el efectivo contado.");
    const reasonCheck = validateCutReason(cents, expectedCash, cutReasonNote);
    if (!reasonCheck.ok) return setError(reasonCheck.error);
    setError("");
    try {
      const sessions = await mesa.sessions(stallId);
      const open = sessions.find(isDayOpen);
      if (!open) return setError("Abre el día en Vender antes del corte.");
      const cut = await mesa.createCashCut({
        day_session_id: open.id,
        counted_cash_cents: cents,
        ...(cutReasonRequired(cents, expectedCash)
          ? { reason: cutReasonNote.trim() }
          : cutReasonNote.trim()
            ? { reason: cutReasonNote.trim() }
            : {}),
      });
      setCuts(await mesa.cashCuts(stallId));
      setCutPreview(null);
      setCounted("");
      setCutReasonNote("");
      setNotice(`Día cerrado · ${cut.result}. Diferencia ${formatCents(cut.difference_cents)}.`);
      void hapticSuccess();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cerrar el día.");
      void hapticError();
    }
  }

  async function createExpense() {
    if (!stallId) return setError("No hay puesto.");
    const cents = pesosToCents(expenseAmount);
    if (concept.trim().length < 2) return setError("Escribe el concepto.");
    if (cents === null || cents < 1) return setError("Escribe el monto.");
    setError("");
    try {
      const created = await mesa.createExpense({
        stall_id: stallId,
        amount_cents: cents,
        concept: concept.trim(),
        payment_source: "cash",
      });
      setExpenses(await mesa.expenses(stallId));
      setNotice(`Gasto ${created.concept} guardado.`);
      setConcept("");
      setExpenseAmount("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar el gasto.");
    }
  }

  async function shareReport() {
    setError("");
    try {
      if (!summary) return setError("Espera a que cargue el reporte del periodo.");
      const text = `Reporte MESA · ${bounds.label}\n${formatCents(summary.sales.total_cents)} en ${summary.sales.sales_count} ventas\nEfectivo ${formatCents(summary.sales.cash_cents)} · CoDi ${formatCents(summary.sales.codi_cents)}\nGastos ${formatCents(summary.expenses.total_cents)} · Merma ${summary.waste.units} pzas\nVentas netas ${formatCents(summary.utility_cents)}`;
      setReportText(text.replace(/\n/g, " · "));
      const prefs = await loadWhatsAppPrefs();
      const digits = prefs.phone.replace(/\D/g, "").slice(-10);
      if (digits.length !== 10) {
        return setError("Configura el teléfono de alertas en el asistente WhatsApp.");
      }
      await Linking.openURL(waMeUrl(digits, text));
      setNotice("Corte listo para enviar por WhatsApp.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo compartir el corte.");
    }
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: space[16], gap: space[12] }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}>
        <Title>Ventas</Title>
        <Segments
          value={segment}
          onChange={setSegment}
          options={[
            { id: "ventas", label: "Ventas" },
            { id: "fiados", label: "Fiados" },
            { id: "merma", label: "Merma" },
            { id: "corte", label: "Corte" },
            { id: "reportes", label: "Reportes" },
            { id: "gastos", label: "Gastos" },
          ]}
        />
        {error && !loading ? <ErrorState message={error} onRetry={() => void onRefresh()} /> : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}

        {segment === "ventas" && loading ? <SkeletonList count={6} accessibilityLabel="Cargando ventas" /> : null}

        {segment === "ventas" && !loading ? (
          <View style={{ gap: space[12] }}>
            <View style={{ flexDirection: "row", gap: space[8] }}>
              {salesPeriodOptions.map((item) => {
                const selected = period === item.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Filtro ${item.label}`}
                    onPress={() => setPeriod(item.id)}
                    style={{
                      flex: 1,
                      minHeight: 40,
                      borderRadius: radius.pill,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: selected ? color.ink : color.surface,
                    }}>
                    <Text
                      style={{
                        fontFamily: fontFamily.semibold,
                        color: selected ? color.bg : color.ink,
                      }}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Segments
              value={listFilter}
              onChange={setListFilter}
              options={[
                { id: "todas", label: "Todas" },
                { id: "pagadas", label: "Pagadas" },
                { id: "por_conciliar", label: "Por conciliar" },
                { id: "fiado", label: "Fiado" },
              ]}
            />

            <Text style={[typography.caption, { color: color.muted }]}>
              {bounds.label}: {visibleTotals.count}{" "}
              {pluralize(visibleTotals.count, "venta", "ventas")} ·{" "}
              {formatCents(visibleTotals.total_cents)}
              {visibleTotals.showPorConciliarSuffix && summary?.sales.por_conciliar_count
                ? ` · ${summary.sales.por_conciliar_count} por conciliar en periodo`
                : ""}
            </Text>

            {sales.length === 0 ? (
              <EmptyState title="Sin ventas" message={`No hay ventas en ${bounds.label.toLowerCase()}.`} />
            ) : visibleSales.length === 0 ? (
              <EmptyState title="Sin coincidencias" message="Prueba otro filtro." />
            ) : (
              visibleSales.map((sale) => {
                const pending = isPorConciliar(sale);
                const isCredit = sale.payment_method === "credit";
                const icon = paymentMethodIcon(sale.payment_method);
                const methodLabel = paymentMethodLabel(sale.payment_method);
                return (
                  <Pressable
                    key={sale.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Detalle venta ${sale.folio}`}
                    onPress={() => void openSaleDetail(sale)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: space[12],
                      paddingVertical: space[12],
                      borderBottomWidth: 1,
                      borderBottomColor: color.line,
                    }}>
                    <View
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: radius.pill,
                        backgroundColor: color.surface,
                        alignItems: "center",
                        justifyContent: "center",
                      }}>
                      <Ionicons name={icon} size={20} color={color.ink} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}>
                        <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>{sale.folio}</Text>
                        {isCredit ? <Pill label="Fiado" tone="warn" /> : null}
                      </View>
                      <Text style={[typography.caption, { color: color.muted }]}>
                        {methodLabel} · {formatSaleTime(sale.created_at)}
                      </Text>
                      {pending ? (
                        <View style={{ gap: 2 }}>
                          <Pill label="Por conciliar" tone="warn" />
                          <Text style={[typography.caption, { color: color.warn }]}>
                            Pago CoDi pendiente de confirmación final
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Money cents={sale.total_cents} size="body" />
                  </Pressable>
                );
              })
            )}
          </View>
        ) : null}

        {segment === "fiados" ? (
          <View style={{ gap: space[12] }}>
            <Text style={[typography.caption, { color: color.muted }]}>
              Solo anota una deuda (sin productos ni stock). Para vender a fiado usa Vender → Fiado.
            </Text>
            <Field label="Nombre" value={customer} onChangeText={setCustomer} />
            <Field label="Monto" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
            <Field label="Fecha límite" value={due} onChangeText={setDue} />
            <ActionButton label="Anotar fiado" onPress={createCredit} />
            {credits.map((credit) => (
              <Card key={credit.id}>
                <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>{credit.customer_name}</Text>
                <Text style={[typography.caption, { color: color.muted }]}>
                  {formatCents(credit.amount_cents)} · {creditStatusLabel(credit.status)} · {credit.due_date}
                </Text>
                {creditStatusLabel(credit.status) !== "Cobrado" ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
                    <ActionButton label="Cobrar efectivo" onPress={() => pay(credit.id, "cash")} />
                    <ActionButton tone="outline" label="Cobrar CoDi" onPress={() => pay(credit.id, "codi")} />
                  </View>
                ) : null}
              </Card>
            ))}
          </View>
        ) : null}

        {segment === "merma" ? (
          <View style={{ gap: space[12] }}>
            {products.map((product) => (
              <Pressable
                key={product.id}
                accessibilityRole="button"
                onPress={() => setProductId(product.id)}
                style={{
                  padding: space[12],
                  borderRadius: radius.control,
                  backgroundColor: product.id === productId ? color.ink : color.surface,
                }}>
                <Text
                  style={{
                    color: product.id === productId ? color.bg : color.ink,
                    fontFamily: fontFamily.semibold,
                  }}>
                  {product.name}
                </Text>
              </Pressable>
            ))}
            <Field label="Cantidad" keyboardType="number-pad" value={wasteQty} onChangeText={setWasteQty} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
              {WASTE_REASONS.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => setReason(item.id)}
                  style={{
                    paddingHorizontal: space[12],
                    paddingVertical: space[8],
                    borderRadius: radius.pill,
                    backgroundColor: item.id === reason ? color.ink : color.surface,
                  }}>
                  <Text
                    style={{
                      color: item.id === reason ? color.bg : color.ink,
                      fontFamily: fontFamily.semibold,
                    }}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ActionButton label="Registrar merma" onPress={registerWaste} />
          </View>
        ) : null}

        {segment === "corte" ? (
          <View style={{ gap: space[16] }}>
            <Card>
              <Text style={[typography.label, { marginBottom: space[4] }]}>Esperado en caja</Text>
              <View style={{ flexDirection: "row", gap: space[16] }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={typography.caption}>{CORTE_CASH_LABEL}</Text>
                  <Money cents={expectedCash} size="h2" />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={typography.caption}>{CORTE_CODI_LABEL}</Text>
                  <Money cents={expectedCodi} size="h2" />
                </View>
              </View>
              {cutPreview || cutSalesSummary ? (
                <Text style={[typography.body, { color: color.ink, marginTop: space[8] }]}>
                  {`${CORTE_UNRECONCILED_LABEL}: ${formatCents(porConciliarCents)}`}
                </Text>
              ) : null}
              {cutPreview ? (
                <View style={{ marginTop: space[12], gap: space[8] }}>
                  <Text
                    accessibilityLabel={`${CORTE_CASH_LABEL} ${formatCents(corteBreakdown.totalCents)} igual a fondo ${formatCents(corteBreakdown.fondoCents)} más efectivo de hoy ${formatCents(corteBreakdown.todayCents)} más acumulado de días anteriores sin corte ${formatCents(corteBreakdown.priorCents)}`}
                    style={[typography.label, { fontFamily: fontFamily.semibold, color: color.ink }]}>
                    {`${CORTE_CASH_LABEL} ${formatCents(corteBreakdown.totalCents)}`}
                  </Text>
                  <Text style={[typography.body, { color: color.ink }]}>
                    {`= Fondo ${formatCents(corteBreakdown.fondoCents)}`}
                  </Text>
                  <Text
                    accessibilityLabel={`Efectivo de hoy: ${formatCents(corteBreakdown.todayCents)}`}
                    style={[typography.body, { color: color.ink }]}>
                    {`+ Efectivo de hoy ${formatCents(corteBreakdown.todayCents)}`}
                  </Text>
                  <Text
                    accessibilityLabel={`Acumulado de días anteriores sin corte: ${formatCents(corteBreakdown.priorCents)}`}
                    style={[typography.body, { color: color.ink }]}>
                    {`+ Acumulado de días anteriores sin corte ${formatCents(corteBreakdown.priorCents)}`}
                  </Text>
                  <Text style={[typography.caption, { color: color.muted, marginTop: space[4] }]}>
                    Si el puesto sigue abierto varios días, el acumulado es el efectivo de días
                    previos en la misma sesión. Hoy = ventas en efectivo + fiados cobrados − gastos −
                    devoluciones de este día.
                  </Text>
                </View>
              ) : (
                <Text style={[typography.caption, { color: color.muted, marginTop: space[8] }]}>
                  Abre el día en el puesto para calcular el esperado.
                </Text>
              )}
              <View style={{ marginTop: space[12], gap: 2 }}>
                <Text
                  accessibilityLabel={`Fiados por cobrar: ${formatCents(pendingCreditsCents)}`}
                  style={[typography.label, { fontFamily: fontFamily.semibold }]}>
                  {`Fiados por cobrar: ${formatCents(pendingCreditsCents)}`}
                </Text>
                <Text style={[typography.caption, { color: color.muted }]}>
                  No se suma al efectivo esperado hasta cobrarlos
                </Text>
              </View>
            </Card>

            <Field
              label="Efectivo contado (lo que hay en caja)"
              keyboardType="decimal-pad"
              value={counted}
              onChangeText={setCounted}
              placeholder="0.00"
            />

            <View
              style={{
                padding: space[16],
                borderRadius: radius.card,
                backgroundColor:
                  differenceCents === null
                    ? color.surface
                    : differenceCents === 0
                      ? color.okSoft
                      : differenceCents > 0
                        ? color.okSoft
                        : color.dangerSoft,
                gap: space[4],
              }}>
              <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>
                Diferencia (contado − esperado)
              </Text>
              {differenceCents === null ? (
                <Text style={[typography.h2, { color: color.muted }]}>—</Text>
              ) : (
                <Money
                  cents={differenceCents}
                  size="h2"
                  tone={differenceCents === 0 ? "ok" : differenceCents > 0 ? "ok" : "danger"}
                />
              )}
              <Text style={[typography.caption, { color: color.muted }]}>
                Positivo = sobra · Negativo = falta · Cero = cuadra
              </Text>
            </View>

            {cutReasonRequired(countedCents, expectedCash) ? (
              <Field
                label="Motivo de la diferencia"
                value={cutReasonNote}
                onChangeText={setCutReasonNote}
                placeholder="Falta o sobra: ¿qué pasó?"
              />
            ) : null}

            <ActionButton label="Cerrar día" onPress={closeDay} />

            <View style={{ gap: space[8] }}>
              <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>
                Supervisión por semana
              </Text>
              <WeeklyCutsPanel
                cuts={cuts}
                stalls={stalls}
                timezone={profile?.business.timezone || "America/Mexico_City"}
                saleYmds={cutHistoryDays}
              />
            </View>
          </View>
        ) : null}

        {segment === "reportes" ? (
          <View style={{ gap: space[16] }}>
            <Banner text={reportText || "Cargando el reporte."} />
            <View style={{ flexDirection: "row", gap: space[8] }}>
              {salesPeriodOptions.map((item) => {
                const on = period === item.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Periodo ${item.label}`}
                    onPress={() => setPeriod(item.id)}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      borderRadius: radius.control,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: on ? color.ink : color.surface,
                    }}>
                    <Text
                      style={{
                        fontFamily: fontFamily.semibold,
                        color: on ? color.bg : color.ink,
                      }}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {best ? (
              <Text style={[typography.body, { color: color.muted }]}>
                Mejor día: {best.label} · {formatCents(best.value)}
              </Text>
            ) : null}
            <View style={{ gap: space[8] }}>
              <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>Por día de la semana</Text>
              <BarChart
                data={weekdayChart}
                format={formatCents}
                loading={chartsLoading}
                accessibilityLabel={
                  best ? `Mejor día: ${best.label}, ${formatCents(best.value)}` : "Ventas por día"
                }
              />
            </View>
            <View style={{ gap: space[8] }}>
              <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>Por hora</Text>
              <BarChart data={hourChart} format={formatCents} loading={chartsLoading} height={120} />
            </View>
            <View style={{ gap: space[8] }}>
              <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>Por puesto</Text>
              <BarChart data={stallChart} format={formatCents} loading={chartsLoading} />
            </View>
            <View style={{ gap: space[8] }}>
              <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>Top productos</Text>
              {summary?.top_products && summary.top_products.length > 0 ? (
                summary.top_products.slice(0, 5).map((item, index) => (
                  <Text key={`${item.product_id ?? item.name ?? index}`} style={typography.body}>
                    {(item.name || item.product_name || "Producto").trim()} ·{" "}
                    {formatCents(item.total_cents ?? 0)}
                    {item.units != null ? ` · ${item.units} pzas` : ""}
                  </Text>
                ))
              ) : (
                <EmptyState title="Sin top productos" message="Aún no hay desglose en el resumen." />
              )}
            </View>
            <ActionButton label="Compartir corte por WhatsApp" onPress={shareReport} />
          </View>
        ) : null}

        {segment === "gastos" ? (
          <View style={{ gap: space[12] }}>
            <Field label="Concepto" value={concept} onChangeText={setConcept} />
            <Field
              label="Monto"
              keyboardType="decimal-pad"
              value={expenseAmount}
              onChangeText={setExpenseAmount}
            />
            <ActionButton label="Guardar gasto" onPress={createExpense} />
            {expenses.map((expense) => (
              <Text key={expense.id} style={typography.body}>
                {expense.concept} · {formatCents(expense.amount_cents)}
              </Text>
            ))}
          </View>
        ) : null}

        {!loading && stalls.length === 0 ? (
          <Banner text="Crea el puesto al registrar el negocio." />
        ) : null}
      </ScrollView>

      <Sheet
        visible={Boolean(detailSale)}
        onClose={() => setDetailSale(null)}
        title={detailSale ? detailSale.folio : "Detalle"}
        accessibilityLabel="Detalle de venta">
        {detailSale ? (
          <View style={{ gap: space[12] }}>
            {detailLoading ? (
              <Text style={[typography.caption, { color: color.muted }]}>Cargando…</Text>
            ) : null}
            <Text style={[typography.caption, { color: color.muted }]}>
              {new Date(detailSale.created_at).toLocaleString("es-MX", {
                timeZone: timezone,
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
              <Pill label={paymentMethodLabel(detailSale.payment_method)} />
              {(() => {
                const linked = credits.find((credit) => credit.sale_id === detailSale.id);
                const statusLabel = saleStatusLabel(detailSale, linked?.status);
                const warn =
                  isPorConciliar(detailSale) ||
                  (isFiadoSale(detailSale) && linked?.status !== "paid");
                return <Pill label={statusLabel} tone={warn ? "warn" : "ok"} />;
              })()}
            </View>
            <Money cents={detailSale.total_cents} size="h2" />
            {(detailSale.items ?? []).map((item) => (
              <View
                key={item.id}
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  gap: space[12],
                  paddingVertical: space[8],
                  borderBottomWidth: 1,
                  borderBottomColor: color.line,
                }}>
                <Text style={[typography.body, { flex: 1 }]}>
                  {item.quantity}× {item.product_name}
                </Text>
                <Money cents={item.line_total_cents} size="body" />
              </View>
            ))}
            {detailSale.change_cents > 0 ? (
              <Text style={[typography.caption, { color: color.muted }]}>
                Cambio {formatCents(detailSale.change_cents)}
              </Text>
            ) : null}
            <ActionButton tone="outline" label="Cerrar" onPress={() => setDetailSale(null)} />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
