import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Image, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { DaySessionOut, PaymentIntentOut, ProductOut, SaleCreateRequest, SaleOut, StallOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { canSell } from "@/logic/guide";
import { enqueueOfflineSale, loadOfflineSales, replaceOfflineSales } from "@/logic/offline";
import { formatCents, isDayOpen, newKey, pesosToCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ActionButton, Avatar, Banner, Field, Screen, Title, font } from "@/ui/ui";

type Line = { product: ProductOut; quantity: number };

export default function SellScreen() {
  const { profile } = useSession();
  const { width } = useWindowDimensions();
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [stallId, setStallId] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [session, setSession] = useState<DaySessionOut | null>(null);
  const [opening, setOpening] = useState("0");
  const [received, setReceived] = useState("");
  const [sheet, setSheet] = useState<"peek" | "pay" | "codi">("peek");
  const [intent, setIntent] = useState<PaymentIntentOut | null>(null);
  const [done, setDone] = useState<SaleOut | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [queued, setQueued] = useState(0);

  const sells = profile
    ? canSell(profile.user.role, profile.business.mode, profile.employee?.can_sell ?? true)
    : false;

  const refreshQueue = useCallback(async () => {
    const pending = await loadOfflineSales();
    setQueued(pending.length);
    if (pending.length === 0) return;
    try {
      const synced = await mesa.syncSales(pending);
      const keep: SaleCreateRequest[] = [];
      let created = 0;
      synced.results.forEach((result, index) => {
        if (result.status === "error") keep.push(pending[index]!);
        else created += 1;
      });
      await replaceOfflineSales(keep);
      setQueued(keep.length);
      if (created > 0) setNotice(`Se sincronizaron ${created} ventas offline.`);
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
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudo cargar la caja.");
      });
    return () => {
      alive = false;
    };
  }, [profile?.employee?.default_stall_id, refreshQueue]);

  useFocusEffect(load);

  const visible = products.filter((product) => product.name.toLowerCase().includes(query.trim().toLowerCase()));
  const total = cart.reduce((sum, line) => sum + line.product.price_cents * line.quantity, 0);
  const count = cart.reduce((sum, line) => sum + line.quantity, 0);
  const tile = Math.floor((Math.min(width, 480) - 40 - 12) / 2);
  const receivedCents = pesosToCents(received);
  const change = receivedCents !== null && receivedCents >= total ? receivedCents - total : null;

  function add(product: ProductOut) {
    if (!sells) {
      setError("En modo Colaborativo el dueño supervisa y no vende.");
      return;
    }
    setDone(null);
    setCart((current) => {
      const found = current.find((line) => line.product.id === product.id);
      if (found) {
        return current.map((line) =>
          line.product.id === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...current, { product, quantity: 1 }];
    });
  }

  function bump(productId: string, delta: number) {
    setCart((current) =>
      current
        .map((line) =>
          line.product.id === productId ? { ...line, quantity: line.quantity + delta } : line,
        )
        .filter((line) => line.quantity > 0),
    );
  }

  async function openDay() {
    if (!stallId) return setError("Primero crea un puesto en Productos.");
    const cents = pesosToCents(opening);
    if (cents === null) return setError("Escribe el efectivo inicial, aunque sea 0.");
    setError("");
    try {
      const opened = await mesa.openDay(stallId, cents);
      setSession(opened);
      setNotice("Día abierto.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo abrir el día.");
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
    const amount = pesosToCents(received || formatCents(total).replace("$", ""));
    if (amount === null) return setError("Escribe cuánto te dieron.");
    if (amount < total) return setError("El efectivo no cubre el total.");
    if (!stallId) return setError("No hay puesto.");
    const activeStall = stallId;
    setError("");
    const payload: SaleCreateRequest = {
      stall_id: activeStall,
      day_session_id: session && isDayOpen(session) ? session.id : "pending",
      items: cart.map((line) => ({ product_id: line.product.id, quantity: line.quantity })),
      amount_received_cents: amount,
      idempotency_key: newKey(),
      client_created_at: new Date().toISOString(),
      offline: false,
    };
    try {
      const day = await ensureSession();
      payload.day_session_id = day.id;
      const sale = await mesa.createSale(payload);
      setDone(sale);
      setCart([]);
      setSheet("peek");
      setNotice(`Cobrado ${sale.folio}. Cambio ${formatCents(sale.change_cents)}.`);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 0 || err.code === "RED")) {
        try {
          const day = session && isDayOpen(session) ? session : null;
          if (!day) throw err;
          payload.day_session_id = day.id;
          payload.offline = true;
          await enqueueOfflineSale(payload);
          setQueued((value) => value + 1);
          setCart([]);
          setSheet("peek");
          setNotice("Sin red: la venta quedó en la cola offline.");
          return;
        } catch {
          // fall through
        }
      }
      setError(err instanceof ApiError ? err.message : "No se pudo cobrar.");
    }
  }

  async function chargeCodi() {
    setError("");
    try {
      const day = await ensureSession();
      const result = await mesa.codi({
        stall_id: stallId,
        day_session_id: day.id,
        items: cart.map((line) => ({ product_id: line.product.id, quantity: line.quantity })),
        idempotency_key: newKey(),
        client_created_at: new Date().toISOString(),
      });
      setIntent(result.intent);
      setSheet("codi");
      if (result.sale) setDone(result.sale);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo crear el cobro CoDi.");
    }
  }

  async function verify() {
    if (!intent) return;
    setError("");
    try {
      const checked = await mesa.verifyIntent(intent.id);
      setIntent(checked);
      if (checked.sale_id) {
        const sale = await mesa.sales(stallId ?? undefined);
        const found = sale.find((item) => item.id === checked.sale_id);
        if (found) setDone(found);
      }
      setNotice(checked.status === "paid" || checked.paid_at ? "CoDi pagado." : `CoDi: ${checked.status}`);
      if (checked.status === "paid" || checked.sale_status === "paid") setCart([]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo verificar CoDi.");
    }
  }

  const qr = useMemo(() => {
    const raw = intent?.qr_image_base64;
    if (!raw) return null;
    return raw.startsWith("data:") ? raw : `data:image/png;base64,${raw}`;
  }, [intent]);

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: cart.length ? 340 : 24 }}
        keyboardShouldPersistTaps="handled">
        <Title>Vender</Title>
        {queued > 0 ? <Banner text={`${queued} ventas esperando sincronizar.`} /> : null}
        {stalls.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {stalls.map((stall) => (
              <Pressable
                key={stall.id}
                accessibilityRole="button"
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
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Banner tone="ok" text={notice} /> : null}
        {done ? (
          <Banner tone="ok" text={`${done.folio} · ${formatCents(done.total_cents)} · ${done.payment_method}`} />
        ) : null}
        {!stallId ? <ActionButton label="Crear puesto" onPress={() => router.push("/productos?nuevo=1")} /> : null}
        {stallId && !session ? (
          <View style={{ gap: 8 }}>
            <Field label="Efectivo inicial" keyboardType="decimal-pad" value={opening} onChangeText={setOpening} />
            <ActionButton label="Abrir día" onPress={openDay} />
          </View>
        ) : null}
        <Field label="Buscar" value={query} onChangeText={setQuery} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {visible.map((product) => (
            <Pressable
              key={product.id}
              accessibilityRole="button"
              onPress={() => add(product)}
              style={{
                width: tile,
                backgroundColor: rules.paper,
                borderRadius: rules.radius,
                borderWidth: 1,
                borderColor: rules.line,
                overflow: "hidden",
              }}>
              <View style={{ height: 112, alignItems: "center", justifyContent: "center", backgroundColor: rules.soft }}>
                <Avatar name={product.name} photoUrl={product.photo_url} size={64} />
              </View>
              <View style={{ padding: 12, gap: 2 }}>
                <Text style={{ fontFamily: font.semibold, fontSize: 16, color: rules.ink }}>{product.name}</Text>
                <Text style={{ fontFamily: font.medium, color: rules.muted }}>{formatCents(product.price_cents)}</Text>
              </View>
            </Pressable>
          ))}
        </View>
        {visible.length === 0 ? (
          <ActionButton label="Registrar primer producto" onPress={() => router.push("/productos?nuevo=1")} />
        ) : null}
      </ScrollView>
      {sells && cart.length > 0 ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: rules.paper,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            borderTopWidth: 1,
            borderColor: rules.line,
            padding: 16,
            gap: 8,
          }}>
          <View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: rules.line }} />
          {cart.map((line) => (
            <View key={line.product.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ flex: 1, fontFamily: font.medium, color: rules.ink }}>{line.product.name}</Text>
              <Pressable accessibilityRole="button" onPress={() => bump(line.product.id, -1)} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: rules.soft, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: font.bold, fontSize: 18 }}>−</Text>
              </Pressable>
              <Text style={{ fontFamily: font.semibold, minWidth: 20, textAlign: "center" }}>{line.quantity}</Text>
              <Pressable accessibilityRole="button" onPress={() => bump(line.product.id, 1)} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: rules.soft, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: font.bold, fontSize: 18 }}>+</Text>
              </Pressable>
            </View>
          ))}
          <Text style={{ fontFamily: font.medium, color: rules.muted }}>{count} productos</Text>
          <Text style={{ fontFamily: font.bold, fontSize: 36, color: rules.ink }}>{formatCents(total)}</Text>
          {sheet === "pay" ? (
            <>
              <Field
                label="Efectivo recibido"
                keyboardType="decimal-pad"
                value={received}
                onChangeText={setReceived}
                placeholder={formatCents(total)}
              />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {rules.cashQuick.map((pesos) => (
                  <Pressable
                    key={pesos}
                    accessibilityRole="button"
                    onPress={() => setReceived(String(Math.max(pesos, Math.ceil(total / 100))))}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: 12,
                      backgroundColor: rules.soft,
                    }}>
                    <Text style={{ fontFamily: font.semibold }}>${pesos}</Text>
                  </Pressable>
                ))}
              </View>
              {change !== null ? (
                <Text style={{ fontFamily: font.semibold, fontSize: 18 }}>Cambio {formatCents(change)}</Text>
              ) : null}
            </>
          ) : null}
          {sheet === "codi" && intent ? (
            <View style={{ alignItems: "center", gap: 8 }}>
              {qr ? (
                <Image source={{ uri: qr }} style={{ width: 180, height: 180 }} />
              ) : (
                <Text selectable style={{ fontFamily: font.regular }}>
                  {intent.qr_string}
                </Text>
              )}
              <Text style={{ fontFamily: font.medium }}>{intent.status}</Text>
              <ActionButton label="Ya pagué, verificar" onPress={verify} />
            </View>
          ) : null}
          {sheet !== "codi" ? (
            <>
              <ActionButton
                label="Cobrar"
                onPress={
                  sheet === "pay"
                    ? chargeCash
                    : async () => {
                        setReceived(formatCents(total).replace("$", ""));
                        setSheet("pay");
                      }
                }
              />
              <ActionButton tone="codi" label="Cobrar con CoDi" onPress={chargeCodi} />
            </>
          ) : null}
        </View>
      ) : null}
      {!sells ? (
        <View style={{ padding: 16 }}>
          <ActionButton tone="outline" label="Ver ventas del día" onPress={() => router.push("/ventas")} />
        </View>
      ) : null}
    </Screen>
  );
}
