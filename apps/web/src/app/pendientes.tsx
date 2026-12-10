import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Platform, ScrollView, Text, View } from "react-native";

import { useSession } from "@/auth/session";
import {
  discardFailed,
  emptyOfflineQueue,
  queueTotals,
  retryFailedSale,
  type OfflineQueueSnapshot,
} from "@/features/sell/offlineQueue";
import { persistAndEmit, syncOfflineQueue } from "@/features/sell/offlineSync";
import { loadOfflineQueue } from "@/features/sell/offlineStore";
import { formatCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ActionButton, BackButton, Banner, Screen, Title, font } from "@/ui/ui";

function saleLabel(sale: {
  idempotency_key: string;
  amount_received_cents: number;
  items: { quantity: number }[];
}) {
  const units = sale.items.reduce((sum, item) => sum + item.quantity, 0);
  return `${units} art. · ${formatCents(sale.amount_received_cents)} · ${sale.idempotency_key.slice(0, 8)}…`;
}

export default function PendientesScreen() {
  const { profile } = useSession();
  const businessId = profile?.business.id;
  const [snapshot, setSnapshot] = useState<OfflineQueueSnapshot>(emptyOfflineQueue());
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => {
    if (!businessId) return;
    let alive = true;
    void loadOfflineQueue(businessId).then((next) => {
      if (alive) setSnapshot(next);
    });
    return () => {
      alive = false;
    };
  }, [businessId]);

  useFocusEffect(
    useCallback(() => {
      return reload();
    }, [reload]),
  );

  const totals = queueTotals(snapshot);

  async function syncNow() {
    if (!businessId) return;
    setBusy(true);
    setError("");
    try {
      const next = await syncOfflineQueue();
      if (next) setSnapshot(next);
      setNotice("Sincronización lista.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo sincronizar.");
    } finally {
      setBusy(false);
    }
  }

  async function onRetry(key: string) {
    if (!businessId) return;
    const result = retryFailedSale(snapshot, key);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await persistAndEmit(result.snapshot);
    setSnapshot(result.snapshot);
    setNotice("Venta devuelta a la cola.");
    await syncNow();
  }

  function onDiscard(key: string) {
    const run = () => {
      void (async () => {
        if (!businessId) return;
        const next = { ...snapshot, failed: discardFailed(snapshot.failed, key) };
        await persistAndEmit(next);
        setSnapshot(next);
        setNotice("Venta descartada.");
      })();
    };
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm("¿Descartar esta venta pendiente?")) run();
      return;
    }
    Alert.alert("Descartar venta", "Se borrará de pendientes y no se enviará al servidor.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Descartar", style: "destructive", onPress: run },
    ]);
  }

  if (!businessId) {
    return (
      <Screen>
        <BackButton onPress={() => router.back()} />
        <Banner tone="error" text="Inicia sesión para ver pendientes." />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <BackButton onPress={() => router.back()} />
        <Title>Pendientes</Title>
        <Text style={{ fontFamily: font.regular, color: rules.muted }}>
          {totals.pending} en cola · {totals.failed} por revisar
        </Text>
        {notice ? <Banner tone="ok" text={notice} /> : null}
        {error ? <Banner tone="error" text={error} /> : null}
        <ActionButton label={busy ? "Sincronizando…" : "Sincronizar ahora"} onPress={() => void syncNow()} />

        <Text style={{ fontFamily: font.semibold, fontSize: 16, color: rules.ink }}>En cola</Text>
        {snapshot.pending.length === 0 ? (
          <Text style={{ fontFamily: font.regular, color: rules.muted }}>Nada pendiente de envío.</Text>
        ) : (
          snapshot.pending.map((sale) => (
            <View
              key={sale.idempotency_key}
              style={{
                padding: 12,
                borderRadius: 12,
                backgroundColor: rules.paper,
                borderWidth: 1,
                borderColor: rules.line,
                gap: 4,
              }}>
              <Text style={{ fontFamily: font.medium, color: rules.ink }}>{saleLabel(sale)}</Text>
              <Text style={{ fontFamily: font.regular, color: rules.muted, fontSize: 12 }}>
                {sale.client_created_at ?? "sin fecha local"}
              </Text>
            </View>
          ))
        )}

        <Text style={{ fontFamily: font.semibold, fontSize: 16, color: rules.ink }}>Por revisar</Text>
        {snapshot.failed.length === 0 ? (
          <Text style={{ fontFamily: font.regular, color: rules.muted }}>Sin errores del servidor.</Text>
        ) : (
          snapshot.failed.map((item) => (
            <View
              key={item.sale.idempotency_key}
              style={{
                padding: 12,
                borderRadius: 12,
                backgroundColor: rules.paper,
                borderWidth: 1,
                borderColor: rules.line,
                gap: 8,
              }}>
              <Text style={{ fontFamily: font.medium, color: rules.ink }}>{saleLabel(item.sale)}</Text>
              <Text style={{ fontFamily: font.regular, color: "#D92D20" }}>{item.detail}</Text>
              <Text style={{ fontFamily: font.regular, color: rules.muted, fontSize: 12 }}>{item.failed_at}</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <ActionButton label="Reintentar" onPress={() => void onRetry(item.sale.idempotency_key)} />
                </View>
                <View style={{ flex: 1 }}>
                  <ActionButton
                    tone="outline"
                    label="Descartar"
                    onPress={() => onDiscard(item.sale.idempotency_key)}
                  />
                </View>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}
