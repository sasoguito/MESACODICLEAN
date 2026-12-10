import NetInfo from "@react-native-community/netinfo";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import { cashIdempotencyKey, codiIdempotencyKey } from "@/api/saleWrite";
import type { DaySessionOut, PaymentIntentOut, ProductOut, SaleCreateRequest, StallOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { isIntentPaid } from "@/features/sell/codiStatus";
import { CartBar } from "@/features/sell/CartBar";
import { CodiSheet } from "@/features/sell/CodiSheet";
import { PaySheet } from "@/features/sell/PaySheet";
import { ProductGrid } from "@/features/sell/ProductGrid";
import { SaleDone } from "@/features/sell/SaleDone";
import { useSaleFlow } from "@/features/sell/useSaleFlow";
import { queueTotals } from "@/features/sell/offlineQueue";
import {
  enqueueOfflineSaleForBusiness,
  subscribeOfflineQueue,
  syncOfflineQueue,
} from "@/features/sell/offlineSync";
import { canSell } from "@/logic/guide";
import { formatCents, isDayOpen, pesosToCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { EmptyState } from "@/ui/EmptyState";
import { OfflinePill } from "@/ui/OfflinePill";
import { Toast } from "@/ui/Toast";
import { ActionButton, Banner, Field, Screen, Title, font } from "@/ui/ui";

export default function SellScreen() {
  const { profile } = useSession();
  const { width } = useWindowDimensions();
  const flow = useSaleFlow();
  const setFlowError = flow.setError;
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [stallId, setStallId] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [query, setQuery] = useState("");
  const [session, setSession] = useState<DaySessionOut | null>(null);
  const [opening, setOpening] = useState("0");
  const [notice, setNotice] = useState("");
  const [queued, setQueued] = useState(0);
  const [offline, setOffline] = useState(false);

  const sells = profile
    ? canSell(profile.user.role, profile.business.mode, profile.employee?.can_sell ?? true)
    : false;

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

  const load = useCallback(() => {
    let alive = true;
    Promise.all([mesa.stalls(), mesa.products()])
      .then(async ([stallList, productList]) => {
        if (!alive) return;
        const active = stallList.filter((stall) => stall.is_active);
        setStalls(active);
        setProducts(productList.filter((product) => product.is_available));
        const preferred = profile?.employee?.default_stall_id;
        const next = active.find((stall) => stall.id === preferred)?.id ?? active[0]?.id ?? null;
        setStallId(next);
        if (next) {
          const sessions = await mesa.sessions(next);
          if (!alive) return;
          setSession(sessions.find(isDayOpen) ?? null);
        }
        await refreshQueue();
      })
      .catch((err: unknown) => {
        if (alive) {
          setFlowError(err instanceof ApiError ? err.message : "No se pudo cargar la caja.");
        }
      });
    return () => {
      alive = false;
    };
  }, [profile?.employee?.default_stall_id, refreshQueue, setFlowError]);

  useFocusEffect(load);

  const visible = products.filter((product) => product.name.toLowerCase().includes(query.trim().toLowerCase()));
  const tile = Math.floor((Math.min(width, 480) - 40 - 12) / 2);
  const phase = flow.state.phase;
  const received = phase.kind === "cash" ? phase.received : "";

  function add(product: ProductOut) {
    if (!sells) {
      flow.setError("En modo Colaborativo el dueño supervisa y no vende.");
      return;
    }
    setNotice("");
    flow.addItem(product);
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
    const payload: SaleCreateRequest = {
      stall_id: stallId,
      day_session_id: session && isDayOpen(session) ? session.id : "pending",
      items: flow.state.cart.map((line) => ({ product_id: line.product.id, quantity: line.quantity })),
      amount_received_cents: amount,
      idempotency_key: cashIdempotencyKey(draftKey),
      client_created_at: new Date().toISOString(),
      offline: false,
    };
    try {
      const day = await ensureSession();
      payload.day_session_id = day.id;
      const sale = await mesa.createSale(payload);
      flow.paid(sale);
      setNotice(`Cobrado ${sale.folio}. Cambio ${formatCents(sale.change_cents)}.`);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 0 || err.code === "RED")) {
        try {
          const day = session && isDayOpen(session) ? session : null;
          if (!day) throw err;
          payload.day_session_id = day.id;
          payload.offline = true;
          if (!businessId) throw err;
          const queuedResult = await enqueueOfflineSaleForBusiness(businessId, payload);
          if (!queuedResult.ok) {
            flow.setError(queuedResult.message);
            return;
          }
          flow.cancel();
          setNotice("Sin red: la venta quedó en la cola offline.");
          return;
        } catch {
          // fall through
        }
      }
      flow.setError(err instanceof ApiError ? err.message : "No se pudo cobrar.");
    }
  }

  async function celebratePaid(sale: { folio: string }) {
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      // web / dispositivos sin háptica
    }
    setNotice(`CoDi pagado · ${sale.folio}`);
  }

  async function resolvePaidFromIntent(checked: PaymentIntentOut) {
    if (!isIntentPaid(checked)) return;
    if (checked.sale_id) {
      const sales = await mesa.sales(stallId ?? undefined);
      const found = sales.find((item) => item.id === checked.sale_id);
      if (found) {
        flow.paid(found);
        await celebratePaid(found);
        return;
      }
    }
    // Intent pagado sin venta en lista: no inventar cobro; avisar estado.
    setNotice("CoDi marcado como pagado. Actualiza ventas si no aparece el folio.");
  }

  async function chargeCodi(draftKeyOverride?: string) {
    if (!stallId) return flow.setError("No hay puesto.");
    const draftKey = draftKeyOverride ?? flow.state.draftKey;
    if (!draftKey) return flow.setError("El carrito no tiene clave de cobro.");
    try {
      const day = await ensureSession();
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
        await celebratePaid(result.sale);
      }
    } catch (err) {
      flow.setError(err instanceof ApiError ? err.message : "No se pudo crear el cobro CoDi.");
    }
  }

  async function renewCodiQr() {
    const nextKey = flow.renewDraftKey();
    await chargeCodi(nextKey);
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          gap: 12,
          paddingBottom: flow.state.cart.length || phase.kind === "done" ? 340 : 24,
        }}
        keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Title>Vender</Title>
          <OfflinePill
            pending={queued}
            offline={offline}
            accessibilityLabel="Ver pendientes offline"
            onPress={() => router.push("/pendientes" as Href)}
          />
        </View>
        {stalls.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {stalls.map((stall) => (
              <Pressable
                key={stall.id}
                accessibilityRole="button"
                accessibilityLabel={stall.name}
                onPress={() => setStallId(stall.id)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 999,
                  backgroundColor: stall.id === stallId ? rules.ink : rules.paper,
                }}>
                <Text style={{ fontFamily: font.semibold, color: stall.id === stallId ? rules.paper : rules.ink }}>
                  {stall.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {!sells ? <Banner text="En modo Colaborativo el dueño supervisa y no vende." /> : null}
        {phase.kind === "error" ? <Banner tone="error" text={phase.message} /> : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}
        {!stallId ? <ActionButton label="Crear puesto" onPress={() => router.push("/productos?nuevo=1")} /> : null}
        {stallId && !session ? (
          <View style={{ gap: 8 }}>
            <Field label="Efectivo inicial" keyboardType="decimal-pad" value={opening} onChangeText={setOpening} />
            <ActionButton label="Abrir día" onPress={openDay} />
          </View>
        ) : null}
        <Field label="Buscar" value={query} onChangeText={setQuery} />
        <ProductGrid products={visible} tileWidth={tile} onAdd={add} />
        {visible.length === 0 ? (
          <EmptyState
            title="Aún no hay productos"
            message="Registra el primero para empezar a vender."
            actionLabel="Registrar primer producto"
            onAction={() => router.push("/productos?nuevo=1")}
          />
        ) : null}
      </ScrollView>

      {phase.kind === "done" ? <SaleDone sale={phase.sale} onNewSale={flow.reset} /> : null}

      {sells && flow.state.cart.length > 0 && phase.kind !== "done" ? (
        <CartBar cart={flow.state.cart} count={flow.count} total={flow.total} onBump={flow.bump}>
          {phase.kind === "codi" ? (
            <CodiSheet
              intent={phase.intent}
              onIntentUpdated={flow.intentUpdated}
              onPaid={resolvePaidFromIntent}
              onCancel={flow.closeCodi}
              onRenewQr={renewCodiQr}
            />
          ) : flow.canCharge ? (
            <PaySheet
              total={flow.total}
              received={received}
              onChangeReceived={(value) => flow.openCash(value)}
              onChargeCash={chargeCash}
              onChargeCodi={chargeCodi}
              showCashForm={phase.kind === "cash"}
              onOpenCash={() => flow.openCash(formatCents(flow.total).replace("$", ""))}
            />
          ) : null}
        </CartBar>
      ) : null}

      {!sells ? (
        <View style={{ padding: 16 }}>
          <ActionButton tone="outline" label="Ver ventas del día" onPress={() => router.push("/ventas")} />
        </View>
      ) : null}
    </Screen>
  );
}
