import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Modal, Pressable, RefreshControl, ScrollView, Switch, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import { BOX_SIZES, CATEGORIES, type ProductOut, type StallOut, type StockLevelOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { PRODUCT_ARCHIVE_SUPPORTED, productRemoved } from "@/logic/capabilities";
import { hapticError, hapticLight, hapticSuccess } from "@/logic/haptics";
import { pickCompressedSquarePhoto, takeCompressedSquarePhoto } from "@/logic/image";
import { pesosToCents } from "@/logic/money";
import { isHiddenOwnerProduct, ownerCatalogProducts } from "@/logic/sellableProducts";
import { formatStockLabel } from "@/logic/text";
import { EmptyState } from "@/ui/EmptyState";
import { ErrorState } from "@/ui/ErrorState";
import { Money } from "@/ui/Money";
import { Sheet } from "@/ui/Sheet";
import { SkeletonList } from "@/ui/SkeletonList";
import { Toast } from "@/ui/Toast";
import { ActionButton, Avatar, Banner, Field, Screen, Segments, Title } from "@/ui/ui";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

type Segment = "catalogo" | "inventario";

export default function ProductsScreen() {
  const { profile } = useSession();
  const isOwner = profile?.user.role === "owner";
  const params = useLocalSearchParams<{ nuevo?: string }>();
  const [segment, setSegment] = useState<Segment>("catalogo");
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [stock, setStock] = useState<StockLevelOut[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("Todo");
  const [showHidden, setShowHidden] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(Boolean(params.nuevo));
  const [menuFor, setMenuFor] = useState<ProductOut | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("Comida");
  const [photo, setPhoto] = useState<string | null>(null);
  const [stallId, setStallId] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [units, setUnits] = useState("1");
  const [boxes, setBoxes] = useState("1");
  const [boxSize, setBoxSize] = useState<(typeof BOX_SIZES)[number]>("20");
  const [mode, setMode] = useState<"unidad" | "caja">("unidad");
  const [editing, setEditing] = useState<ProductOut | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  /** Producto pendiente de confirmar eliminación (desde el menú ⋯, no desde Editar). */
  const [pendingDelete, setPendingDelete] = useState<ProductOut | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchLists = useCallback(async () => {
    const [productList, stallList, stockList] = await Promise.all([
      mesa.products(),
      mesa.stalls(),
      mesa.stock(),
    ]);
    setProducts(productList);
    setStalls(stallList.filter((stall) => stall.is_active));
    setStock(stockList);
    setStallId((current) => current ?? stallList.find((stall) => stall.is_active)?.id ?? null);
    setProductId((current) => current ?? productList[0]?.id ?? null);
  }, []);

  const load = useCallback(() => {
    let alive = true;
    setError("");
    void fetchLists()
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof ApiError ? err.message : "No se pudieron cargar los productos.");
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
      setError(err instanceof ApiError ? err.message : "No se pudieron cargar los productos.");
      void hapticError();
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      if (!params.nuevo) return;
      // Abrir alta al llegar con ?nuevo=1 (guía de inicio / Vender vacío).
      const id = requestAnimationFrame(() => {
        setEditing(null);
        setName("");
        setPrice("");
        setPhoto(null);
        setCategory("Comida");
        setSheetOpen(true);
      });
      return () => cancelAnimationFrame(id);
    }, [params.nuevo]),
  );

  const categories = useMemo(() => {
    const set = new Set<string>(["Todo"]);
    for (const product of products) {
      if (product.category?.trim()) set.add(product.category.trim());
    }
    return Array.from(set);
  }, [products]);

  const matchingProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((product) => {
      if (q && !product.name.toLowerCase().includes(q)) return false;
      if (filterCategory !== "Todo" && (product.category ?? "") !== filterCategory) return false;
      return true;
    });
  }, [products, query, filterCategory]);
  const hiddenCount = useMemo(
    () => matchingProducts.filter(isHiddenOwnerProduct).length,
    [matchingProducts],
  );
  const visible = useMemo(
    () =>
      isOwner
        ? ownerCatalogProducts(matchingProducts, showHidden)
        : matchingProducts.filter((product) => !product.archived_at),
    [isOwner, matchingProducts, showHidden],
  );

  async function applyPhoto(result: Awaited<ReturnType<typeof pickCompressedSquarePhoto>>) {
    if (!result.ok) {
      if (result.reason === "cancel") return;
      return setError(result.message);
    }
    setError("");
    setPhoto(result.dataUrl);
  }

  function openNew() {
    resetForm();
    setSheetOpen(true);
  }

  function startEdit(product: ProductOut) {
    setMenuFor(null);
    setEditing(product);
    setName(product.name);
    setPrice((product.price_cents / 100).toFixed(2));
    setCategory((product.category as (typeof CATEGORIES)[number]) || "Otro");
    setPhoto(product.photo_url);
    setSheetOpen(true);
  }

  function resetForm() {
    setEditing(null);
    setName("");
    setPrice("");
    setPhoto(null);
    setCategory("Comida");
  }

  function closeSheet() {
    setSheetOpen(false);
    setDeleteError("");
    resetForm();
  }

  function askDelete(product: ProductOut) {
    setMenuFor(null);
    setDeleteError("");
    setPendingDelete(product);
  }

  function closeDeleteConfirm() {
    if (deleting) return;
    setPendingDelete(null);
    setDeleteError("");
  }

  async function removeProduct() {
    if (!PRODUCT_ARCHIVE_SUPPORTED || !pendingDelete || deleting) return;
    setDeleting(true);
    setDeleteError("");
    setError("");
    const target = pendingDelete;
    try {
      await mesa.deleteProduct(target.id);
      const listAfter = await mesa.products();
      setProducts(listAfter);
      if (!productRemoved(listAfter, target.id)) {
        setDeleteError("No se pudo quitar el producto");
        void hapticError();
        return;
      }
      setNotice("Producto eliminado");
      void hapticSuccess();
      setPendingDelete(null);
      if (editing?.id === target.id) closeSheet();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "No se pudo eliminar el producto.";
      setDeleteError(message);
      void hapticError();
    } finally {
      setDeleting(false);
    }
  }

  async function markPendingSoldOut() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const updated = await mesa.markSoldOut(pendingDelete.id);
      setProducts(await mesa.products());
      setNotice(`${updated.name} está agotado.`);
      void hapticLight();
      setPendingDelete(null);
      if (editing?.id === updated.id) closeSheet();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : "No se pudo marcar agotado.");
      void hapticError();
    } finally {
      setDeleting(false);
    }
  }

  async function saveProduct() {
    const cents = pesosToCents(price);
    if (name.trim().length < 2) return setError("Escribe el nombre.");
    if (cents === null) return setError("Escribe el precio.");
    setError("");
    try {
      const body = {
        name: name.trim(),
        price_cents: cents,
        category,
        photo_url: photo,
        is_available: editing?.is_available ?? true,
      };
      const saved = editing
        ? await mesa.updateProduct(editing.id, body)
        : await mesa.createProduct(body);
      setNotice(`${saved.name} quedó guardado.`);
      void hapticSuccess();
      closeSheet();
      setProducts(await mesa.products());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar.");
      void hapticError();
    }
  }

  async function toggle(product: ProductOut, next: boolean) {
    if (togglingId) return;
    setError("");
    setTogglingId(product.id);
    // Optimistic UI while the sold-out / available endpoints round-trip.
    setProducts((list) =>
      list.map((item) => (item.id === product.id ? { ...item, is_available: next } : item)),
    );
    try {
      const updated = next ? await mesa.markAvailable(product.id) : await mesa.markSoldOut(product.id);
      setProducts(await mesa.products());
      setNotice(updated.is_available ? `${updated.name} está disponible.` : `${updated.name} está agotado.`);
      void hapticLight();
    } catch (err) {
      setProducts((list) =>
        list.map((item) => (item.id === product.id ? { ...item, is_available: product.is_available } : item)),
      );
      setError(err instanceof ApiError ? err.message : "No se pudo cambiar el producto.");
      void hapticError();
    } finally {
      setTogglingId(null);
    }
  }

  async function enterStock() {
    if (!stallId || !productId) return setError("Elige puesto y producto.");
    setError("");
    try {
      const body =
        mode === "unidad"
          ? {
              stall_id: stallId,
              product_id: productId,
              mode: "unidad" as const,
              units: Number(units),
            }
          : {
              stall_id: stallId,
              product_id: productId,
              mode: "caja" as const,
              boxes: Number(boxes),
              box_size: boxSize,
              box_units: boxSize === "personalizada" ? Number(units) : undefined,
            };
      if (mode === "unidad" && (!Number.isInteger(body.units) || (body.units ?? 0) < 1)) {
        return setError("Las unidades son un entero mayor a 0.");
      }
      if (mode === "caja" && (!Number.isInteger(body.boxes) || (body.boxes ?? 0) < 1)) {
        return setError("Las cajas son un entero mayor a 0.");
      }
      const result = await mesa.inventoryEntry(body);
      setStock(await mesa.stock(stallId));
      setNotice(`Inventario actualizado: ${result.stock.quantity} unidades.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar la entrada.");
    }
  }

  const stallCount = stalls.filter((stall) => stall.is_active).length || stalls.length;
  const stockOf = (product: string) =>
    stock.filter((item) => item.product_id === product).reduce((sum, item) => sum + item.quantity, 0);
  const stockLabel = (product: string) => formatStockLabel(stockOf(product), stallCount);

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: space[16], gap: space[12] }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[12] }}>
          <Title>Productos</Title>
          {isOwner ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Nuevo producto"
              onPress={openNew}
              style={{
                minHeight: 44,
                paddingHorizontal: space[12],
                borderRadius: radius.control,
                backgroundColor: color.ink,
                alignItems: "center",
                justifyContent: "center",
              }}>
              <Text style={[typography.label, { color: color.bg, fontFamily: fontFamily.semibold }]}>Nuevo</Text>
            </Pressable>
          ) : null}
        </View>

        <Segments
          value={segment}
          onChange={setSegment}
          options={[
            { id: "catalogo", label: "Catálogo" },
            { id: "inventario", label: "Inventario" },
          ]}
        />

        {isOwner ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ver inventario por puesto"
            onPress={() => router.push("/inventario")}
            style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={[typography.caption, { color: color.muted }]}>Ver inventario por puesto</Text>
          </Pressable>
        ) : null}

        {error && !loading ? <ErrorState message={error} onRetry={() => void onRefresh()} /> : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}

        {segment === "catalogo" && loading ? <SkeletonList count={6} accessibilityLabel="Cargando productos" /> : null}

        {segment === "catalogo" && !loading ? (
          <>
            <Field label="Buscar" value={query} onChangeText={setQuery} placeholder="Nombre del producto" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[8] }}>
              {categories.map((item) => {
                const selected = item === filterCategory;
                return (
                  <Pressable
                    key={item}
                    accessibilityRole="button"
                    accessibilityLabel={`Categoría ${item}`}
                    onPress={() => setFilterCategory(item)}
                    style={{
                      paddingHorizontal: space[12],
                      paddingVertical: space[8],
                      borderRadius: radius.pill,
                      backgroundColor: selected ? color.ink : color.surface,
                    }}>
                    <Text
                      style={{
                        fontFamily: fontFamily.semibold,
                        color: selected ? color.bg : color.ink,
                      }}>
                      {item}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {isOwner && hiddenCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Ocultos (${hiddenCount}), ${showHidden ? "ocultar" : "mostrar"}`}
                onPress={() => setShowHidden((current) => !current)}
                style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={[typography.caption, { color: color.muted }]}>
                  {`Ocultos (${hiddenCount}) · ${showHidden ? "Ocultar" : "Mostrar"}`}
                </Text>
              </Pressable>
            ) : null}

            {products.length > 0 ? (
              <Text style={[typography.caption, { color: color.muted }]}>
                Agotado oculta el producto en Vender; puedes volver a activarlo.
              </Text>
            ) : null}

            {products.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: space[24], gap: space[16] }}>
                <View
                  style={{
                    width: 88,
                    height: 88,
                    borderRadius: radius.card,
                    backgroundColor: color.surface,
                    alignItems: "center",
                    justifyContent: "center",
                  }}>
                  <Ionicons name="cube-outline" size={40} color={color.muted} />
                </View>
                <EmptyState
                  title="Aún no hay productos"
                  message={
                    isOwner
                      ? "Registra el primero con foto y precio para empezar a vender."
                      : "Pide al dueño que registre productos para vender."
                  }
                  actionLabel={isOwner ? "Registrar primer producto" : undefined}
                  onAction={isOwner ? openNew : undefined}
                />
              </View>
            ) : visible.length === 0 ? (
              <EmptyState title="Sin coincidencias" message="Prueba otra búsqueda o categoría." />
            ) : (
              visible.map((product) => (
                <View
                  key={product.id}
                  style={{
                    flexDirection: "row",
                    gap: space[12],
                    alignItems: "center",
                    paddingVertical: space[12],
                    borderBottomWidth: 1,
                    borderBottomColor: color.line,
                  }}>
                  <Avatar
                    name={product.name}
                    photoUrl={product.photo_url}
                    size={56}
                    recyclingKey={`product-${product.id}`}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[typography.label, { fontFamily: fontFamily.semibold }]} numberOfLines={1}>
                      {product.name}
                    </Text>
                    <Money cents={product.price_cents} size="body" />
                  </View>
                  {isOwner ? (
                    <View style={{ alignItems: "center", gap: 2, maxWidth: 88 }}>
                      <Switch
                        accessibilityLabel={
                          product.is_available
                            ? `Disponible en Vender, ${product.name}`
                            : `Agotado, oculto en Vender, ${product.name}`
                        }
                        accessibilityHint="Agotado oculta el producto en Vender; puedes volver a activarlo."
                        value={product.is_available}
                        disabled={togglingId === product.id}
                        onValueChange={(next) => void toggle(product, next)}
                        trackColor={{ false: color.line, true: color.okSoft }}
                        thumbColor={product.is_available ? color.ok : color.muted}
                      />
                      <Text style={[typography.caption, { textAlign: "center" }]}>
                        {product.is_available ? "En Vender" : "Oculto"}
                      </Text>
                    </View>
                  ) : (
                    <Text style={[typography.caption, { color: color.muted, maxWidth: 72, textAlign: "center" }]}>
                      {product.is_available ? "En Vender" : "Oculto"}
                    </Text>
                  )}
                  {isOwner ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Menú de ${product.name}`}
                      onPress={() => setMenuFor(product)}
                      hitSlop={8}
                      style={{
                        width: 44,
                        height: 44,
                        alignItems: "center",
                        justifyContent: "center",
                      }}>
                      <Ionicons name="ellipsis-horizontal" size={22} color={color.ink} />
                    </Pressable>
                  ) : null}
                </View>
              ))
            )}
          </>
        ) : null}

        {segment === "inventario" ? (
          <View style={{ gap: space[12] }}>
            <View style={{ flexDirection: "row", gap: space[8] }}>
              {(["unidad", "caja"] as const).map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  onPress={() => setMode(item)}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    borderRadius: radius.control,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: mode === item ? color.ink : color.surface,
                  }}>
                  <Text
                    style={{
                      fontFamily: fontFamily.semibold,
                      color: mode === item ? color.bg : color.ink,
                    }}>
                    {item === "unidad" ? "Suelto" : "Caja"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ScrollView horizontal contentContainerStyle={{ gap: space[8] }}>
              {stalls.map((stall) => (
                <Pressable
                  key={stall.id}
                  accessibilityRole="button"
                  onPress={() => setStallId(stall.id)}
                  style={{
                    padding: space[12],
                    borderRadius: radius.control,
                    backgroundColor: stall.id === stallId ? color.ink : color.surface,
                  }}>
                  <Text
                    style={{
                      color: stall.id === stallId ? color.bg : color.ink,
                      fontFamily: fontFamily.semibold,
                    }}>
                    {stall.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            {products.map((product) => {
              const label = stockLabel(product.id);
              return (
                <Pressable
                  key={product.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${product.name}, ${label}`}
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
                    {product.name} · {label}
                  </Text>
                </Pressable>
              );
            })}
            {mode === "caja" ? (
              <>
                <Field label="Cajas" keyboardType="number-pad" value={boxes} onChangeText={setBoxes} />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
                  {BOX_SIZES.map((size) => (
                    <Pressable
                      key={size}
                      accessibilityRole="button"
                      onPress={() => setBoxSize(size)}
                      style={{
                        paddingHorizontal: space[12],
                        paddingVertical: space[8],
                        borderRadius: radius.pill,
                        backgroundColor: boxSize === size ? color.ink : color.surface,
                      }}>
                      <Text
                        style={{
                          fontFamily: fontFamily.semibold,
                          color: boxSize === size ? color.bg : color.ink,
                        }}>
                        {size === "personalizada" ? "Otra" : size}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {boxSize === "personalizada" ? (
                  <Field label="Unidades por caja" keyboardType="number-pad" value={units} onChangeText={setUnits} />
                ) : null}
              </>
            ) : (
              <Field label="Unidades" keyboardType="number-pad" value={units} onChangeText={setUnits} />
            )}
            <ActionButton label="Registrar entrada" onPress={enterStock} />
          </View>
        ) : null}
      </ScrollView>

      <Sheet
        fullscreen
        visible={sheetOpen}
        onClose={closeSheet}
        title={editing ? "Editar producto" : "Nuevo producto"}
        accessibilityLabel={editing ? "Editar producto" : "Nuevo producto"}>
        <View style={{ alignItems: "center", gap: space[12] }}>
          <Avatar
            name={name || "Nuevo"}
            photoUrl={photo}
            size={160}
            recyclingKey={editing ? `product-edit-${editing.id}` : "product-new"}
          />
          <View style={{ flexDirection: "row", gap: space[8], width: "100%" }}>
            <View style={{ flex: 1 }}>
              <ActionButton
                tone="outline"
                label="Cámara"
                onPress={() => void takeCompressedSquarePhoto().then(applyPhoto)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <ActionButton
                tone="outline"
                label="Galería"
                onPress={() => void pickCompressedSquarePhoto().then(applyPhoto)}
              />
            </View>
          </View>
        </View>
        <Field label="Nombre" value={name} onChangeText={setName} autoFocus={!editing} />
        <Field
          label="Precio"
          keyboardType="decimal-pad"
          value={price}
          onChangeText={setPrice}
          placeholder="0.00"
        />
        <Text style={typography.caption}>Categoría</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
          {CATEGORIES.map((item) => {
            const selected = item === category;
            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityLabel={`Categoría ${item}`}
                onPress={() => setCategory(item)}
                style={{
                  paddingHorizontal: space[12],
                  paddingVertical: space[8],
                  borderRadius: radius.pill,
                  backgroundColor: selected ? color.ink : color.surface,
                }}>
                <Text
                  style={{
                    fontFamily: fontFamily.semibold,
                    color: selected ? color.bg : color.ink,
                  }}>
                  {item}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <ActionButton label={editing ? "Guardar cambios" : "Guardar producto"} onPress={saveProduct} />
      </Sheet>

      {PRODUCT_ARCHIVE_SUPPORTED ? (
        <Sheet
          visible={Boolean(pendingDelete)}
          onClose={closeDeleteConfirm}
          title="Eliminar producto"
          accessibilityLabel="Confirmar eliminar producto">
          <Text style={typography.body}>
            ¿Eliminar {pendingDelete?.name}? Las ventas anteriores se conservan. No se puede deshacer.
          </Text>
          {deleteError ? <Banner tone="error" text={deleteError} /> : null}
          <ActionButton tone="danger" label="Eliminar" disabled={deleting} onPress={removeProduct} />
          {deleteError ? (
            <ActionButton
              tone="outline"
              label="Marcar agotado"
              disabled={deleting}
              onPress={markPendingSoldOut}
            />
          ) : null}
          <ActionButton tone="outline" label="Cancelar" disabled={deleting} onPress={closeDeleteConfirm} />
        </Sheet>
      ) : null}

      <Modal visible={Boolean(menuFor)} transparent animationType="fade" onRequestClose={() => setMenuFor(null)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar menú"
          onPress={() => setMenuFor(null)}
          style={{ flex: 1, backgroundColor: "rgba(15, 17, 21, 0.36)", justifyContent: "flex-end" }}>
          <View
            style={{
              backgroundColor: color.bg,
              borderTopLeftRadius: radius.sheet,
              borderTopRightRadius: radius.sheet,
              padding: space[16],
              gap: space[8],
            }}>
            <Text style={[typography.caption, { color: color.muted }]}>{menuFor?.name}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Editar"
              onPress={() => {
                if (menuFor) startEdit(menuFor);
              }}
              style={{
                minHeight: 52,
                borderRadius: radius.control,
                backgroundColor: color.surface,
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "row",
                gap: space[8],
              }}>
              <Ionicons name="create-outline" size={20} color={color.ink} />
              <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>Editar</Text>
            </Pressable>
            {PRODUCT_ARCHIVE_SUPPORTED ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Eliminar producto"
                onPress={() => {
                  if (menuFor) askDelete(menuFor);
                }}
                style={{
                  minHeight: 52,
                  borderRadius: radius.control,
                  backgroundColor: color.dangerSoft,
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "row",
                  gap: space[8],
                }}>
                <Ionicons name="trash-outline" size={20} color={color.danger} />
                <Text style={[typography.label, { fontFamily: fontFamily.semibold, color: color.danger }]}>
                  Eliminar
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancelar"
              onPress={() => setMenuFor(null)}
              style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
              <Text style={[typography.label, { color: color.muted }]}>Cancelar</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </Screen>
  );
}
