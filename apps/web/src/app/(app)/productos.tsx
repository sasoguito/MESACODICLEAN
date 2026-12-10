import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import { CATEGORIES, type ProductOut, type StallOut, type StockLevelOut } from "@/api/types";
import { formatCents, pesosToCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ActionButton, Avatar, Banner, Field, Screen, Segments, Title, font } from "@/ui/ui";

type Segment = "catalogo" | "inventario" | "nuevo";

export default function ProductsScreen() {
  const params = useLocalSearchParams<{ nuevo?: string }>();
  const [segment, setSegment] = useState<Segment>(params.nuevo ? "nuevo" : "catalogo");
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [stock, setStock] = useState<StockLevelOut[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("Comida");
  const [photo, setPhoto] = useState<string | null>(null);
  const [stallId, setStallId] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [units, setUnits] = useState("1");
  const [editing, setEditing] = useState<ProductOut | null>(null);
  const [editPrice, setEditPrice] = useState("");

  const load = useCallback(() => {
    let alive = true;
    Promise.all([mesa.products(), mesa.stalls(), mesa.stock()])
      .then(([productList, stallList, stockList]) => {
        if (!alive) return;
        setProducts(productList);
        setStalls(stallList.filter((stall) => stall.is_active));
        setStock(stockList);
        setStallId((current) => current ?? stallList.find((stall) => stall.is_active)?.id ?? null);
        setProductId((current) => current ?? productList[0]?.id ?? null);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudieron cargar los productos.");
      });
    return () => {
      alive = false;
    };
  }, []);

  useFocusEffect(load);

  async function pickPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return setError("Activa el permiso de fotos.");
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: "images", base64: true, quality: 0.3 });
    if (result.canceled) return;
    const asset = result.assets[0];
    const next = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
    if (next.length > 180000) return setError("La foto pesa demasiado. Se queda la inicial.");
    setPhoto(next);
  }

  async function saveProduct() {
    const cents = pesosToCents(price);
    if (name.trim().length < 2) return setError("Escribe el nombre.");
    if (cents === null) return setError("Escribe el precio.");
    setError("");
    try {
      const created = await mesa.createProduct({
        name: name.trim(),
        price_cents: cents,
        category,
        photo_url: photo,
        is_available: true,
      });
      setNotice(`${created.name} quedó en el catálogo.`);
      setName("");
      setPrice("");
      setPhoto(null);
      setSegment("catalogo");
      const fresh = await mesa.products();
      setProducts(fresh);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar.");
    }
  }

  async function savePrice() {
    if (!editing) return;
    const cents = pesosToCents(editPrice);
    if (cents === null) return setError("Escribe el precio.");
    setError("");
    try {
      const updated = await mesa.updateProduct(editing.id, { price_cents: cents });
      setProducts(await mesa.products());
      setEditing(null);
      setNotice(`${updated.name} ahora cuesta ${formatCents(updated.price_cents)}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo actualizar.");
    }
  }

  async function toggle(product: ProductOut) {
    setError("");
    try {
      const updated = product.is_available ? await mesa.markSoldOut(product.id) : await mesa.markAvailable(product.id);
      setProducts(await mesa.products());
      setNotice(updated.is_available ? `${updated.name} está disponible.` : `${updated.name} está agotado.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cambiar el producto.");
    }
  }

  async function enterStock() {
    if (!stallId || !productId) return setError("Elige puesto y producto.");
    const quantity = Number(units);
    if (!Number.isInteger(quantity) || quantity < 1) return setError("Las unidades son un entero mayor a 0.");
    setError("");
    try {
      const result = await mesa.inventoryEntry({
        stall_id: stallId,
        product_id: productId,
        mode: "unidad",
        units: quantity,
      });
      setStock(await mesa.stock(stallId));
      setNotice(`Inventario actualizado: ${result.stock.quantity} unidades.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar la entrada.");
    }
  }

  const stockOf = (product: string) => stock.filter((item) => item.product_id === product).reduce((sum, item) => sum + item.quantity, 0);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Title>Productos</Title>
        <Segments
          value={segment}
          onChange={setSegment}
          options={[
            { id: "catalogo", label: "Catálogo" },
            { id: "inventario", label: "Inventario" },
            { id: "nuevo", label: "Nuevo" },
          ]}
        />
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Banner tone="ok" text={notice} /> : null}
        {segment === "catalogo" ? (
          products.length === 0 ? (
            <ActionButton label="Registrar primer producto" onPress={() => setSegment("nuevo")} />
          ) : (
            products.map((product) => (
              <Pressable key={product.id} accessibilityRole="button" onPress={() => { setEditing(product); setEditPrice((product.price_cents / 100).toFixed(2)); }} style={{ flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: rules.paper, borderRadius: rules.radius, padding: 12 }}>
                <Avatar name={product.name} photoUrl={product.photo_url} size={56} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: font.semibold, color: rules.ink }}>{product.name}</Text>
                  <Text style={{ fontFamily: font.regular, color: rules.muted }}>{formatCents(product.price_cents)} · {product.is_available ? "Disponible" : "Agotado"} · stock {stockOf(product.id)}</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={() => toggle(product)} style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={{ fontFamily: font.semibold, color: rules.ink }}>{product.is_available ? "Agotar" : "Activar"}</Text>
                </Pressable>
              </Pressable>
            ))
          )
        ) : null}
        {editing ? (
          <View style={{ gap: 8 }}>
            <Field label={`Precio de ${editing.name}`} keyboardType="decimal-pad" value={editPrice} onChangeText={setEditPrice} />
            <ActionButton label="Guardar precio" onPress={savePrice} />
          </View>
        ) : null}
        {segment === "inventario" ? (
          <View style={{ gap: 10 }}>
            <Text style={{ fontFamily: font.medium, color: rules.muted }}>Entrada por unidad</Text>
            <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
              {stalls.map((stall) => (
                <Pressable key={stall.id} accessibilityRole="button" onPress={() => setStallId(stall.id)} style={{ padding: 10, borderRadius: 12, backgroundColor: stall.id === stallId ? rules.ink : rules.paper }}>
                  <Text style={{ color: stall.id === stallId ? rules.paper : rules.ink, fontFamily: font.semibold }}>{stall.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            {products.map((product) => (
              <Pressable key={product.id} accessibilityRole="button" onPress={() => setProductId(product.id)} style={{ padding: 12, borderRadius: 12, backgroundColor: product.id === productId ? rules.ink : rules.paper }}>
                <Text style={{ color: product.id === productId ? rules.paper : rules.ink, fontFamily: font.semibold }}>{product.name} · {stockOf(product.id)}</Text>
              </Pressable>
            ))}
            <Field label="Unidades" keyboardType="number-pad" value={units} onChangeText={setUnits} />
            <ActionButton label="Registrar entrada" onPress={enterStock} />
          </View>
        ) : null}
        {segment === "nuevo" ? (
          <View style={{ gap: 10 }}>
            <View style={{ alignItems: "flex-start", gap: 8 }}>
              <Avatar name={name || "Nuevo"} photoUrl={photo} />
              <Text style={{ fontFamily: font.medium, color: rules.muted, fontSize: 13 }}>Foto (opcional)</Text>
              <ActionButton tone="outline" label={photo ? "Cambiar foto" : "Agregar foto"} onPress={pickPhoto} />
            </View>
            <Field label="Nombre" value={name} onChangeText={setName} />
            <Field label="Precio" keyboardType="decimal-pad" value={price} onChangeText={setPrice} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {CATEGORIES.map((item) => (
                <Pressable key={item} accessibilityRole="button" onPress={() => setCategory(item)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: item === category ? rules.ink : rules.paper }}>
                  <Text style={{ fontFamily: font.semibold, color: item === category ? rules.paper : rules.ink }}>{item}</Text>
                </Pressable>
              ))}
            </View>
            <ActionButton label="Guardar producto" onPress={saveProduct} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
