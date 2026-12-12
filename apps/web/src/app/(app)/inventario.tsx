import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import {
  BOX_SIZES,
  WASTE_REASONS,
  type InventoryMovementOut,
  type ProductOut,
  type StallOut,
  type StockLevelOut,
} from "@/api/types";
import { useSession } from "@/auth/session";
import {
  allowedSegments,
  resolveInventorySegment,
  segmentOptions,
  type InventorySegment,
} from "@/logic/inventoryAccess";
import { formatCents, pesosToCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ownerCatalogProducts } from "@/logic/sellableProducts";
import { EmptyState } from "@/ui/EmptyState";
import { Toast } from "@/ui/Toast";
import { ActionButton, Banner, Field, Screen, Segments, Title, font } from "@/ui/ui";
import { color, space, type as typography } from "@/ui/theme";

function movementLabel(type: string): string {
  if (type === "entry" || type === "entrada") return "Entrada";
  if (type === "waste" || type === "merma") return "Merma";
  if (type === "expense" || type === "gasto") return "Gasto";
  return type;
}

function formatMovementTime(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("es-MX", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      day: "numeric",
      month: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function InventoryScreen() {
  const { profile } = useSession();
  const allowed = allowedSegments(profile);
  const segmentOpts = segmentOptions(allowed);
  const canMerchandise = allowed.includes("entrada");
  const canWaste = allowed.includes("merma") || allowed.includes("gasto");
  const [segment, setSegment] = useState<InventorySegment>(() => allowed[0] ?? "entrada");
  // Derive active segment during render (no setState-in-effect) when permissions change.
  const activeSegment = resolveInventorySegment(segment, allowed);
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [stock, setStock] = useState<StockLevelOut[]>([]);
  const [stallId, setStallId] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [units, setUnits] = useState("1");
  const [boxes, setBoxes] = useState("1");
  const [boxSize, setBoxSize] = useState<(typeof BOX_SIZES)[number]>("20");
  const [mode, setMode] = useState<"unidad" | "caja">("caja");
  const [reason, setReason] = useState<(typeof WASTE_REASONS)[number]["id"]>("roto");
  const [concept, setConcept] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [movements, setMovements] = useState<InventoryMovementOut[]>([]);
  const timezone = profile?.business.timezone || "America/Mexico_City";

  const fetchLists = useCallback(async () => {
    const [productList, stallList, stockList] = await Promise.all([
      mesa.products(),
      mesa.stalls(),
      mesa.stock(),
    ]);
    const inventoryProducts = ownerCatalogProducts(productList);
    setProducts(productList);
    const active = stallList.filter((stall) => stall.is_active);
    setStalls(active);
    setStock(stockList);
    let resolvedStall: string | null = null;
    setStallId((current) => {
      resolvedStall =
        current && active.some((stall) => stall.id === current)
          ? current
          : profile?.employee?.default_stall_id ?? active[0]?.id ?? null;
      return resolvedStall;
    });
    setProductId((current) =>
      current && inventoryProducts.some((product) => product.id === current)
        ? current
        : inventoryProducts[0]?.id ?? null,
    );
    try {
      setMovements(
        await mesa.inventoryMovements({
          stall_id: resolvedStall ?? undefined,
          limit: 12,
        }),
      );
    } catch {
      setMovements([]);
    }
  }, [profile?.employee?.default_stall_id]);

  const load = useCallback(() => {
    let alive = true;
    void fetchLists()
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudo cargar el inventario.");
      })
      .finally(() => {
        if (alive) setRefreshing(false);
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
      setError(err instanceof ApiError ? err.message : "No se pudo cargar el inventario.");
    } finally {
      setRefreshing(false);
    }
  }

  const stockOf = (product: string) =>
    stock.filter((item) => item.product_id === product).reduce((sum, item) => sum + item.quantity, 0);

  async function enterStock() {
    if (!canMerchandise) return setError("No tienes permiso para entradas.");
    if (!stallId || !productId) return setError("Elige puesto y producto.");
    setError("");
    try {
      const body =
        mode === "unidad"
          ? { stall_id: stallId, product_id: productId, mode: "unidad" as const, units: Number(units) }
          : {
              stall_id: stallId,
              product_id: productId,
              mode: "caja" as const,
              boxes: Number(boxes),
              box_size: boxSize,
              box_units: boxSize === "personalizada" ? Number(units) : undefined,
            };
      const result = await mesa.inventoryEntry(body);
      setStock(await mesa.stock(stallId));
      setMovements(await mesa.inventoryMovements({ stall_id: stallId, limit: 12 }));
      setNotice(`Quedaron ${result.stock.quantity} unidades.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar la entrada.");
    }
  }

  async function logWaste() {
    if (!canWaste) return setError("No tienes permiso para merma.");
    if (!stallId || !productId) return setError("Elige puesto y producto.");
    const quantity = Number(units);
    if (!Number.isInteger(quantity) || quantity < 1) return setError("La cantidad debe ser un entero.");
    setError("");
    try {
      await mesa.waste({ stall_id: stallId, product_id: productId, quantity, reason });
      setStock(await mesa.stock(stallId));
      setMovements(await mesa.inventoryMovements({ stall_id: stallId, limit: 12 }));
      setNotice("Merma registrada.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar la merma.");
    }
  }

  async function logExpense() {
    if (!canWaste) return setError("No tienes permiso para gastos.");
    const cents = pesosToCents(expenseAmount);
    if (!stallId) return setError("Elige un puesto.");
    if (concept.trim().length < 2) return setError("Escribe el concepto.");
    if (cents === null || cents < 1) return setError("Escribe el monto.");
    setError("");
    try {
      await mesa.createExpense({
        stall_id: stallId,
        amount_cents: cents,
        concept: concept.trim(),
        payment_source: "cash",
      });
      setNotice("Gasto registrado.");
      setConcept("");
      setExpenseAmount("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar el gasto.");
    }
  }

  const readOnly = allowed.length === 0;

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}>
        <Title>Inventario</Title>
        {segmentOpts.length > 1 ? (
          <Segments value={activeSegment} onChange={setSegment} options={segmentOpts} />
        ) : null}
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}
        <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
          {stalls.map((stall) => (
            <Pressable
              key={stall.id}
              accessibilityRole="button"
              onPress={() => setStallId(stall.id)}
              style={{
                padding: 10,
                borderRadius: 12,
                backgroundColor: stall.id === stallId ? rules.ink : rules.paper,
              }}>
              <Text style={{ color: stall.id === stallId ? rules.paper : rules.ink, fontFamily: font.semibold }}>
                {stall.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        {ownerCatalogProducts(products).map((product) => (
          <Pressable
            key={product.id}
            accessibilityRole="button"
            onPress={() => setProductId(product.id)}
            style={{
              padding: 12,
              borderRadius: 12,
              backgroundColor: product.id === productId ? rules.ink : rules.paper,
            }}>
            <Text style={{ color: product.id === productId ? rules.paper : rules.ink, fontFamily: font.semibold }}>
              {product.name} · {stockOf(product.id)} · {formatCents(product.price_cents)}
            </Text>
          </Pressable>
        ))}
        {readOnly ? (
          <EmptyState title="Tu cuenta no tiene permisos de inventario. Pídele al dueño que te los active." />
        ) : null}
        {!readOnly && activeSegment === "entrada" ? (
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["caja", "unidad"] as const).map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  onPress={() => setMode(item)}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    borderRadius: 12,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: mode === item ? rules.ink : rules.paper,
                  }}>
                  <Text style={{ fontFamily: font.semibold, color: mode === item ? rules.paper : rules.ink }}>
                    {item === "caja" ? "Caja 20/10/5" : "Suelto"}
                  </Text>
                </Pressable>
              ))}
            </View>
            {mode === "caja" ? (
              <>
                <Field label="Cajas" keyboardType="number-pad" value={boxes} onChangeText={setBoxes} />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {BOX_SIZES.map((size) => (
                    <Pressable
                      key={size}
                      accessibilityRole="button"
                      onPress={() => setBoxSize(size)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 999,
                        backgroundColor: boxSize === size ? rules.ink : rules.paper,
                      }}>
                      <Text style={{ fontFamily: font.semibold, color: boxSize === size ? rules.paper : rules.ink }}>
                        {size}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <Field label="Unidades" keyboardType="number-pad" value={units} onChangeText={setUnits} />
            )}
            <ActionButton label="Registrar entrada" onPress={enterStock} />
          </View>
        ) : null}
        {!readOnly && activeSegment === "merma" ? (
          <View style={{ gap: 10 }}>
            <Field label="Cantidad" keyboardType="number-pad" value={units} onChangeText={setUnits} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {WASTE_REASONS.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => setReason(item.id)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 999,
                    backgroundColor: reason === item.id ? rules.ink : rules.paper,
                  }}>
                  <Text style={{ fontFamily: font.semibold, color: reason === item.id ? rules.paper : rules.ink }}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ActionButton label="Registrar merma" onPress={logWaste} />
          </View>
        ) : null}
        {!readOnly && activeSegment === "gasto" ? (
          <View style={{ gap: 10 }}>
            <Field label="Concepto" value={concept} onChangeText={setConcept} placeholder="Bolsa" />
            <Field label="Monto" keyboardType="decimal-pad" value={expenseAmount} onChangeText={setExpenseAmount} />
            <ActionButton label="Registrar gasto" onPress={logExpense} />
          </View>
        ) : null}

        <View style={{ gap: space[8], marginTop: space[8] }}>
          <Text style={[typography.label, { color: color.muted }]}>Historial reciente</Text>
          {movements.length === 0 ? (
            <Text style={[typography.caption, { color: color.muted }]}>
              Aún no hay movimientos en este puesto.
            </Text>
          ) : (
            movements.map((move) => {
              const productName =
                products.find((product) => product.id === move.product_id)?.name ?? "Producto";
              const who = move.actor_name?.trim() || "Usuario";
              const when = formatMovementTime(move.created_at, timezone);
              return (
                <View
                  key={move.id}
                  style={{
                    padding: space[12],
                    borderRadius: 12,
                    backgroundColor: rules.paper,
                    gap: 4,
                  }}>
                  <Text style={{ fontFamily: font.semibold, color: rules.ink }}>
                    {movementLabel(move.movement_type)} · {productName}
                  </Text>
                  <Text style={[typography.caption, { color: color.muted }]}>
                    {who} · {when}
                    {move.quantity_delta !== 0 ? ` · ${move.quantity_delta > 0 ? "+" : ""}${move.quantity_delta}` : ""}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}
