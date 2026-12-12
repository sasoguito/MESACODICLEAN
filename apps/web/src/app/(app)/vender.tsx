import NetInfo from "@react-native-community/netinfo";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AppState,
  type AppStateStatus,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { ApiError, mesa } from "@/api/client";
import { cashIdempotencyKey, codiIdempotencyKey } from "@/api/saleWrite";
import type {
  DaySessionOut,
  PaymentIntentOut,
  ProductOut,
  ReportSummaryOut,
  SaleCreateRequest,
  StallOut,
} from "@/api/types";
import { useSession } from "@/auth/session";
import { isIntentPaid } from "@/features/sell/codiStatus";
import { CartBar } from "@/features/sell/CartBar";
import { CodiSheet } from "@/features/sell/CodiSheet";
import { PaySheet } from "@/features/sell/PaySheet";
import { ProductGrid } from "@/features/sell/ProductGrid";
import { QtyEditor } from "@/features/sell/QtyEditor";
import { SaleDone } from "@/features/sell/SaleDone";
import { useSaleFlow } from "@/features/sell/useSaleFlow";
import { queueTotals } from "@/features/sell/offlineQueue";
import {
  enqueueOfflineSaleForBusiness,
  subscribeOfflineQueue,
  syncOfflineQueue,
} from "@/features/sell/offlineSync";
import { canSell } from "@/logic/guide";
import {
  chargeFailureMessage,
  noteCodiChargeFailure,
} from "@/logic/codiReadiness";
import { hapticError, hapticLight, hapticSuccess } from "@/logic/haptics";
import { formatCents, isDayOpen, pesosToCents } from "@/logic/money";
import { applyQuickIncrement } from "@/logic/quickIncrement";
import { sellableCatalogProducts } from "@/logic/sellableProducts";
import { isStockStale, stockMapFromLevels } from "@/logic/stockCap";
import { applySaleToStock, type SaleStockLine } from "@/logic/stockMath";
import { EmptyState } from "@/ui/EmptyState";
import { ErrorState } from "@/ui/ErrorState";
import { Money } from "@/ui/Money";
import { OfflinePill } from "@/ui/OfflinePill";
import { SkeletonGrid } from "@/ui/Skeleton";
import { Toast } from "@/ui/Toast";
import { ActionButton, Banner, Field, Screen, Title } from "@/ui/ui";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

export default function SellScreen() {
  const { profile } = useSession();
  const { width } = useWindowDimensions();
  const flow = useSaleFlow();
  const setFlowError = flow.setError;
  const selectFlowStall = flow.selectStall;
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [stallId, setStallId] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("Todo");
  const [session, setSession] = useState<DaySessionOut | null>(null);
  const [opening, setOpening] = useState("0");
  const [notice, setNotice] = useState("");
  const [queued, setQueued] = useState(0);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [creditCustomerName, setCreditCustomerName] = useState<string | null>(null);
  const [qtyProduct, setQtyProduct] = useState<ProductOut | null>(null);
  const [report, setReport] = useState<ReportSummaryOut | null>(null);
  const [stockByProduct, setStockByProduct] = useState<Record<string, number>>({});
  const [stockFetchedAt, setStockFetchedAt] = useState<number | null>(null);
  const [codiBlockNonce, setCodiBlockNonce] = useState(0);

  const sells = profile
    ? canSell(profile.user.role, profile.business.mode, profile.employee?.can_sell ?? true)
    : false;
  const collaborativoOwner = profile?.user.role === "owner" && profile.business.mode === "colaborativo";
  const businessId = profile?.business.id;

  useEffect(() => {
    return subscribeOfflineQueue((snapshot) => {
      setQueued(queueTotals(snapshot).total);
    });
  }, []);

  useEffect(() => {
    return NetInfo.addEventListener((state) => {
      setOffline(!(state.isConnected && state.isInternetReachable !== false));
    });
  }, []);

  const refreshQueue = useCallback(async () => {
    try {
      const next = await syncOfflineQueue();
      if (next) setQueued(queueTotals(next).total);
    } catch {
      // keep queue until the network returns
    }
  }, []);

  const loadStock = useCallback(async (forStall: string | null) => {
    if (!forStall) {
      setStockByProduct({});
      setStockFetchedAt(null);
      return;
    }
    try {
      const levels = await mesa.stock(forStall);
      setStockByProduct(stockMapFromLevels(levels));
      setStockFetchedAt(Date.now());
    } catch {
      // Sin inventario fresco: no bloqueamos el carrito (servidor decide).
      setStockFetchedAt(null);
    }
  }, []);

  const cartStockLines = useCallback((): SaleStockLine[] => {
    return flow.state.cart.map((line) => ({
      product_id: line.product.id,
      quantity: line.quantity,
    }));
  }, [flow.state.cart]);

  /** Tras cobro pagado o cola offline: descuento local inmediato + recarga del servidor. */
  const refreshStockAfterSale = useCallback(
    (lines: SaleStockLine[]) => {
      setStockByProduct((prev) => applySaleToStock(prev, lines));
      void loadStock(stallId);
    },
    [loadStock, stallId],
  );

  const fetchLists = useCallback(async () => {
    const tasks: Promise<unknown>[] = [mesa.stalls(), mesa.products()];
    if (collaborativoOwner) tasks.push(mesa.report().catch(() => null));
    const [stallList, productList, summary] = await Promise.all(tasks);
    const active = (stallList as StallOut[]).filter((stall) => stall.is_active);
    setStalls(active);
    setProducts(productList as ProductOut[]);
    if (summary) setReport(summary as ReportSummaryOut);
    const preferred = profile?.employee?.default_stall_id;
    const next = active.find((stall) => stall.id === preferred)?.id ?? active[0]?.id ?? null;
    setStallId(next);
    selectFlowStall(next);
    if (next) {
      const sessions = await mesa.sessions(next);
      setSession(sessions.find(isDayOpen) ?? null);
    }
    await loadStock(next);
    await refreshQueue();
  }, [
    collaborativoOwner,
    loadStock,
    profile?.employee?.default_stall_id,
    refreshQueue,
    selectFlowStall,
  ]);

  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    setLoadError("");
    void fetchLists()
      .catch((err: unknown) => {
        if (!alive) return;
        const message = err instanceof ApiError ? err.message : "No se pudo cargar la caja.";
        setLoadError(message);
        setFlowError(message);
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
  }, [fetchLists, setFlowError]);

  useFocusEffect(load);

  // Recarga inventario al enfocar la pantalla (además del load completo).
  useFocusEffect(
    useCallback(() => {
      void loadStock(stallId);
    }, [loadStock, stallId]),
  );

  // Recarga inventario al volver la app a primer plano.
  useEffect(() => {
    const onChange = (next: AppStateStatus) => {
      if (next === "active") void loadStock(stallId);
    };
    const sub = AppState.addEventListener("change", onChange);
    return () => sub.remove();
  }, [loadStock, stallId]);

  async function onRefresh() {
    setRefreshing(true);
    setLoadError("");
    try {
      await fetchLists();
    } catch (err: unknown) {
      const message = err instanceof ApiError ? err.message : "No se pudo cargar la caja.";
      setLoadError(message);
      setFlowError(message);
      void hapticError();
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const product of products) {
      if (product.category?.trim()) set.add(product.category.trim());
    }
    return ["Todo", ...Array.from(set).sort((a, b) => a.localeCompare(b, "es"))];
  }, [products]);

  const visible = sellableCatalogProducts(products).filter((product) => {
    const q = query.trim().toLowerCase();
    if (q && !product.name.toLowerCase().includes(q)) return false;
    if (category !== "Todo" && (product.category ?? "") !== category) return false;
    return true;
  });

  const cols = width >= 768 ? 3 : 2;
  const tile = Math.floor((Math.min(width, 480) - 40 - 12 * (cols - 1)) / cols);
  const phase = flow.state.phase;
  const received = phase.kind === "cash" ? phase.received : "";
  const quantities = Object.fromEntries(flow.state.cart.map((line) => [line.product.id, line.quantity]));
  const dayOpen = Boolean(session && isDayOpen(session));
  const paying = phase.kind === "codi" || checkoutOpen;
  const collapsed = Boolean(
    sells && flow.state.cart.length > 0 && phase.kind !== "done" && !paying,
  );
  const expandedCheckout = Boolean(
    sells && flow.state.cart.length > 0 && phase.kind !== "done" && paying,
  );

  const stockStale = isStockStale(stockFetchedAt);

  function stockOpts(productId: string) {
    return {
      stock: stockByProduct[productId] ?? null,
      stale: stockStale,
    };
  }

  function add(product: ProductOut) {
    if (!sells) {
      flow.setError("En modo Colaborativo el dueño supervisa y no vende.");
      return;
    }
    if (!product.is_available) return;
    const opts = stockOpts(product.id);
    const before = flow.state.cart.find((line) => line.product.id === product.id)?.quantity ?? 0;
    if (!opts.stale && opts.stock != null && before >= opts.stock) {
      setNotice(
        opts.stock <= 0 ? "Sin inventario" : `Solo quedan ${opts.stock} de ${product.name}`,
      );
      return;
    }
    setNotice("");
    flow.addItem(product, opts);
    void hapticLight();
  }

  function bumpWithStock(productId: string, delta: number) {
    const opts = stockOpts(productId);
    const before = flow.state.cart.find((line) => line.product.id === productId)?.quantity ?? 0;
    const name = products.find((item) => item.id === productId)?.name ?? "este producto";
    const { capped } = applyQuickIncrement(before, delta, opts.stock, opts.stale);
    if (capped && opts.stock != null) {
      setNotice(`Solo quedan ${opts.stock} de ${name}`);
    }
    if (delta > 0 && !opts.stale && opts.stock != null && before >= opts.stock) {
      return;
    }
    flow.bump(productId, delta, opts);
  }

  function openCheckout() {
    setCheckoutOpen(true);
    const exact = (flow.total / 100).toFixed(flow.total % 100 === 0 ? 0 : 2);
    flow.openCash(exact);
  }

  async function openDay() {
    if (!stallId) return flow.setError("Primero crea un puesto en Productos.");
    const cents = pesosToCents(opening);
    if (cents === null) return flow.setError("Escribe el efectivo inicial, aunque sea 0.");
    try {
      const opened = await mesa.openDay(stallId, cents);
      setSession(opened);
      setNotice("Día abierto.");
    } catch (err) {
      flow.setError(err instanceof ApiError ? err.message : "No se pudo abrir el día.");
    }
  }

  async function ensureSession() {
    if (!stallId) throw new ApiError(400, "SIN_PUESTO", "No hay puesto.");
    if (session && isDayOpen(session)) return session;
    const opened = await mesa.openDay(stallId, pesosToCents(opening) ?? 0);
    setSession(opened);
    return opened;
  }

  async function chargeCash() {
    const amount = pesosToCents(received || formatCents(flow.total).replace("$", ""));
    if (amount === null) return flow.setError("Escribe cuánto te dieron.");
    if (amount < flow.total) return flow.setError("El efectivo no cubre el total.");
    if (!stallId) return flow.setError("No hay puesto.");
    const draftKey = flow.state.draftKey;
    if (!draftKey) return flow.setError("El carrito no tiene clave de cobro.");
    setCreditCustomerName(null);
    const payload: SaleCreateRequest = {
      stall_id: stallId,
      day_session_id: session && isDayOpen(session) ? session.id : "pending",
      items: flow.state.cart.map((line) => ({ product_id: line.product.id, quantity: line.quantity })),
      amount_received_cents: amount,
      payment_method: "cash",
      idempotency_key: cashIdempotencyKey(draftKey),
      client_created_at: new Date().toISOString(),
      offline: false,
    };
    try {
      const day = await ensureSession();
      payload.day_session_id = day.id;
      const soldLines = cartStockLines();
      const sale = await mesa.createSale(payload);
      flow.paid(sale);
      refreshStockAfterSale(soldLines);
      void hapticSuccess();
      setNotice(`Cobrado ${sale.folio}. Cambio ${formatCents(sale.change_cents)}.`);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 0 || err.code === "RED")) {
        try {
          const day = session && isDayOpen(session) ? session : null;
          if (!day) throw err;
          payload.day_session_id = day.id;
          payload.offline = true;
          if (!businessId) throw err;
          const soldLines = cartStockLines();
          const queuedResult = await enqueueOfflineSaleForBusiness(businessId, payload);
          if (!queuedResult.ok) {
            flow.setError(queuedResult.message);
            void hapticError();
            return;
          }
          flow.cancel();
          setCheckoutOpen(false);
          setQtyProduct(null);
          refreshStockAfterSale(soldLines);
          setNotice("Sin red: la venta quedó en la cola offline.");
          return;
        } catch {
          // fall through
        }
      }
      if (err instanceof ApiError && err.status === 409) {
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.warn("[mesa] createSale 409", err.status, err.code, err.message);
        }
        flow.setError(
          chargeFailureMessage({
            role: profile?.user.role ?? "employee",
            chargeKind: "cash",
            status: err.status,
            code: err.code,
          }),
        );
        void loadStock(stallId);
      } else {
        flow.setError(err instanceof ApiError ? err.message : "No se pudo cobrar.");
      }
      void hapticError();
    }
  }

  async function chargeCredit(input: {
    customer_name: string;
    due_date: string;
    customer_phone?: string;
  }) {
    if (!stallId) return flow.setError("No hay puesto.");
    const draftKey = flow.state.draftKey;
    if (!draftKey) return flow.setError("El carrito no tiene clave de cobro.");
    const payload: SaleCreateRequest = {
      stall_id: stallId,
      day_session_id: session && isDayOpen(session) ? session.id : "pending",
      items: flow.state.cart.map((line) => ({ product_id: line.product.id, quantity: line.quantity })),
      amount_received_cents: 0,
      payment_method: "credit",
      credit: {
        customer_name: input.customer_name,
        due_date: input.due_date,
        customer_phone: input.customer_phone ?? null,
      },
      idempotency_key: `${cashIdempotencyKey(draftKey)}-credit`,
      client_created_at: new Date().toISOString(),
      offline: false,
    };
    try {
      const day = await ensureSession();
      payload.day_session_id = day.id;
      const soldLines = cartStockLines();
      const sale = await mesa.createSale(payload);
      setCreditCustomerName(input.customer_name);
      flow.paid(sale);
      refreshStockAfterSale(soldLines);
      void hapticSuccess();
      setNotice(`Fiado a ${input.customer_name} · ${sale.folio}.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        flow.setError(
          chargeFailureMessage({
            role: profile?.user.role ?? "employee",
            chargeKind: "cash",
            status: err.status,
            code: err.code,
          }),
        );
        void loadStock(stallId);
      } else {
        flow.setError(err instanceof ApiError ? err.message : "No se pudo anotar el fiado.");
      }
      void hapticError();
    }
  }

  async function celebratePaid(sale: { folio: string }) {
    await hapticSuccess();
    setNotice(`CoDi pagado · ${sale.folio}`);
  }

  async function resolvePaidFromIntent(checked: PaymentIntentOut) {
    if (!isIntentPaid(checked)) return;
    if (checked.sale_id) {
      const soldLines = cartStockLines();
      const sales = await mesa.sales(stallId ?? undefined);
      const found = sales.find((item) => item.id === checked.sale_id);
      if (found) {
        flow.paid(found);
        refreshStockAfterSale(soldLines);
        await celebratePaid(found);
        return;
      }
    }
    setNotice("CoDi marcado como pagado. Actualiza ventas si no aparece el folio.");
  }

  async function chargeCodi(draftKeyOverride?: string) {
    if (!stallId) return flow.setError("No hay puesto.");
    const draftKey = draftKeyOverride ?? flow.state.draftKey;
    if (!draftKey) return flow.setError("El carrito no tiene clave de cobro.");
    try {
      const day = await ensureSession();
      const soldLines = cartStockLines();
      const result = await mesa.codi({
        stall_id: stallId,
        day_session_id: day.id,
        items: flow.state.cart.map((line) => ({ product_id: line.product.id, quantity: line.quantity })),
        idempotency_key: codiIdempotencyKey(draftKey),
        client_created_at: new Date().toISOString(),
      });
      flow.openCodi(result.intent);
      if (result.sale && isIntentPaid(result.intent)) {
        flow.paid(result.sale);
        refreshStockAfterSale(soldLines);
        await celebratePaid(result.sale);
      }
    } catch (err) {
      if (typeof __DEV__ !== "undefined" && __DEV__ && err instanceof ApiError) {
        // Detalle crudo para mapear códigos reales en errorCopy (R3-4).
        console.warn("[mesa] chargeCodi error", err.status, err.code, err.message);
      }
      const role = profile?.user.role ?? "employee";
      const status = err instanceof ApiError ? err.status : 0;
      const code = err instanceof ApiError ? err.code : undefined;
      flow.setError(chargeFailureMessage({ role, chargeKind: "codi", status, code }));
      noteCodiChargeFailure(role);
      setCodiBlockNonce((n) => n + 1);
      // Si el servidor indicó conflicto de stock en CoDi, igual refresca inventario.
      if (err instanceof ApiError && err.status === 409) {
        void loadStock(stallId);
      }
      void hapticError();
    }
  }

  async function renewCodiQr() {
    const nextKey = flow.renewDraftKey();
    await chargeCodi(nextKey);
  }

  function setProductQty(next: number) {
    if (!qtyProduct) return;
    const current = quantities[qtyProduct.id] ?? 0;
    const opts = stockOpts(qtyProduct.id);
    const capped =
      !opts.stale && opts.stock != null ? Math.min(next, opts.stock) : next;
    if (capped < next && opts.stock != null) {
      setNotice(`Solo quedan ${opts.stock} de ${qtyProduct.name}`);
    }
    const delta = capped - current;
    if (delta === 0) return;
    if (current === 0 && delta > 0) {
      for (let i = 0; i < delta; i += 1) flow.addItem(qtyProduct, opts);
      return;
    }
    flow.bump(qtyProduct.id, delta, opts);
  }

  if (collaborativoOwner) {
    return (
      <Screen>
        <ScrollView
          contentContainerStyle={{ padding: space[16], gap: space[12] }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}>
          <Title>Hoy</Title>
          {loadError ? <ErrorState message={loadError} onRetry={() => void onRefresh()} /> : null}
          <OfflinePill
            pending={queued}
            offline={offline}
            accessibilityLabel="Ver pendientes offline"
            onPress={() => router.push("/pendientes" as Href)}
          />
          <Banner text="En modo Colaborativo supervisas. Quien vende es el empleado." />
          <View
            style={{
              backgroundColor: color.bg,
              borderRadius: radius.card,
              borderWidth: 1,
              borderColor: color.line,
              padding: space[16],
              gap: space[8],
            }}>
            <Text style={[typography.caption, { color: color.muted }]}>Ventas de hoy</Text>
            <Money cents={report?.sales.total_cents ?? 0} size="display" />
            <View style={{ flexDirection: "row", gap: space[12] }}>
              <View style={{ flex: 1 }}>
                <Text style={typography.caption}>Efectivo</Text>
                <Money cents={report?.sales.cash_cents ?? 0} size="label" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={typography.caption}>CoDi</Text>
                <Money cents={report?.sales.codi_cents ?? 0} size="label" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={typography.caption}>Ventas netas</Text>
                <Money cents={report?.utility_cents ?? 0} size="label" />
              </View>
            </View>
            {(report?.sales.por_conciliar_count ?? 0) > 0 ? (
              <Text style={[typography.caption, { color: color.muted }]}>
                Por conciliar: {formatCents(report?.sales.por_conciliar_cents ?? 0)} · aparte del
                CoDi confirmado
              </Text>
            ) : null}
          </View>
          <ActionButton label="Ver ventas" onPress={() => router.push("/ventas")} />
          <ActionButton tone="outline" label="Empleados" onPress={() => router.push("/empleados")} />
          <ActionButton tone="outline" label="Asistente Pey" onPress={() => router.push("/pey" as Href)} />
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{
          padding: space[16],
          gap: space[12],
          paddingBottom: flow.state.cart.length || phase.kind === "done" ? 200 : 24,
        }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Title>Vender</Title>
          <OfflinePill
            pending={queued}
            offline={offline}
            accessibilityLabel="Ver pendientes offline"
            onPress={() => router.push("/pendientes" as Href)}
          />
        </View>
        {loadError && !loading ? <ErrorState message={loadError} onRetry={() => void onRefresh()} /> : null}

        {stalls.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {stalls.map((stall) => (
              <Pressable
                key={stall.id}
                accessibilityRole="button"
                accessibilityLabel={stall.name}
                onPress={() => {
                  setStallId(stall.id);
                  selectFlowStall(stall.id);
                  void (async () => {
                    try {
                      const sessions = await mesa.sessions(stall.id);
                      setSession(sessions.find(isDayOpen) ?? null);
                      await loadStock(stall.id);
                    } catch {
                      await loadStock(stall.id);
                    }
                  })();
                }}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: radius.pill,
                  backgroundColor: stall.id === stallId ? color.ink : color.surface,
                }}>
                <Text
                  style={{
                    fontFamily: fontFamily.semibold,
                    color: stall.id === stallId ? color.bg : color.ink,
                  }}>
                  {stall.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {phase.kind === "error" ? <Banner tone="error" text={phase.message} /> : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}

        {!stallId ? (
          <EmptyState
            title="Sin puesto"
            message="Crea un puesto para empezar a cobrar."
            actionLabel="Crear puesto"
            onAction={() => router.push("/productos?nuevo=1")}
          />
        ) : null}

        {stallId && !dayOpen ? (
          <View
            style={{
              gap: space[8],
              padding: space[12],
              borderRadius: radius.card,
              backgroundColor: color.warnSoft,
              borderWidth: 1,
              borderColor: color.warnSoft,
            }}>
            <Text style={[typography.label, { color: color.warn }]}>
              Día sin abrir — se abrirá solo al cobrar, o ábrelo ahora.
            </Text>
            <Field label="Efectivo inicial" keyboardType="decimal-pad" value={opening} onChangeText={setOpening} />
            <ActionButton label="Abrir día" onPress={openDay} />
          </View>
        ) : null}

        {stallId ? (
          <>
            <Field label="Buscar producto…" value={query} onChangeText={setQuery} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {categories.map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityLabel={`Categoría ${item}`}
                  onPress={() => setCategory(item)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: radius.pill,
                    backgroundColor: category === item ? color.ink : color.surface,
                  }}>
                  <Text
                    style={{
                      fontFamily: fontFamily.semibold,
                      color: category === item ? color.bg : color.ink,
                    }}>
                    {item}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        {loading ? <SkeletonGrid count={6} tileHeight={160} /> : null}

        {!loading && stallId && stockStale ? (
          <Banner text="Inventario sin actualizar" />
        ) : null}

        {!loading && stallId && visible.length > 0 ? (
          <ProductGrid
            products={visible}
            tileWidth={tile}
            quantities={quantities}
            stockByProduct={stockByProduct}
            stockStale={stockStale}
            onAdd={add}
            onEditQuantity={setQtyProduct}
          />
        ) : null}

        {!loading && stallId && products.length === 0 ? (
          <EmptyState
            title="Aún no hay productos"
            message="Registra el primero para empezar a vender."
            actionLabel="Registrar primer producto"
            onAction={() => router.push("/productos?nuevo=1")}
          />
        ) : null}

        {!loading && stallId && products.length > 0 && visible.length === 0 ? (
          <EmptyState title="Sin coincidencias" message="Prueba otra búsqueda o categoría." />
        ) : null}
      </ScrollView>

      {phase.kind === "done" ? (
        <SaleDone
          sale={phase.sale}
          creditCustomerName={creditCustomerName}
          onNewSale={() => {
            setCheckoutOpen(false);
            setCreditCustomerName(null);
            flow.reset();
          }}
        />
      ) : null}

      {collapsed ? (
        <CartBar
          cart={flow.state.cart}
          count={flow.count}
          total={flow.total}
          collapsed
          onOpenCheckout={openCheckout}
          onBump={bumpWithStock}
        />
      ) : null}

      {expandedCheckout ? (
        <CartBar
          cart={flow.state.cart}
          count={flow.count}
          total={flow.total}
          collapsed={false}
          onOpenCheckout={openCheckout}
          onBump={bumpWithStock}
          onClearCart={() => {
            flow.reset();
            setCheckoutOpen(false);
          }}>
          {phase.kind === "codi" ? (
            <CodiSheet
              intent={phase.intent}
              onIntentUpdated={flow.intentUpdated}
              onPaid={resolvePaidFromIntent}
              onCancel={() => {
                flow.closeCodi();
                setCheckoutOpen(false);
              }}
              onRenewQr={renewCodiQr}
            />
          ) : (
            <PaySheet
              total={flow.total}
              received={received}
              onChangeReceived={(value) => flow.openCash(value)}
              onChargeCash={chargeCash}
              onChargeCodi={chargeCodi}
              onChargeCredit={chargeCredit}
              onBack={() => setCheckoutOpen(false)}
              codiBlockNonce={codiBlockNonce}
            />
          )}
        </CartBar>
      ) : null}

      <QtyEditor
        product={qtyProduct}
        quantity={qtyProduct ? quantities[qtyProduct.id] ?? 0 : 0}
        visible={Boolean(qtyProduct)}
        onChange={setProductQty}
        onClose={() => setQtyProduct(null)}
      />
    </Screen>
  );
}
