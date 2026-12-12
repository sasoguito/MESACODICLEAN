import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { CreditOut, StallOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { hapticError, hapticSuccess } from "@/logic/haptics";
import { formatCents, pesosToCents } from "@/logic/money";
import { creditStatusLabel, isCreditPending } from "@/logic/salesPeriod";
import { EmptyState } from "@/ui/EmptyState";
import { ErrorState } from "@/ui/ErrorState";
import { SkeletonList } from "@/ui/SkeletonList";
import { Toast } from "@/ui/Toast";
import { ActionButton, Card, Field, Muted, Screen, Title } from "@/ui/ui";
import { color, fontFamily, space, type as typography } from "@/ui/theme";

export default function CreditsScreen() {
  const { profile } = useSession();
  const [credits, setCredits] = useState<CreditOut[]>([]);
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [stallId, setStallId] = useState<string | null>(null);
  const [customer, setCustomer] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchLists = useCallback(async () => {
    setDue((current) => current || new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    const [creditList, stallList] = await Promise.all([mesa.credits(), mesa.stalls()]);
    setCredits(creditList);
    const active = stallList.filter((stall) => stall.is_active);
    setStalls(active);
    setStallId((current) => current ?? profile?.employee?.default_stall_id ?? active[0]?.id ?? null);
  }, [profile?.employee?.default_stall_id]);

  const load = useCallback(() => {
    let alive = true;
    setError("");
    void fetchLists()
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof ApiError ? err.message : "No se pudieron cargar los fiados.");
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
      setError(err instanceof ApiError ? err.message : "No se pudieron cargar los fiados.");
      void hapticError();
    } finally {
      setRefreshing(false);
      setLoading(false);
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
      void hapticSuccess();
      setCustomer("");
      setAmount("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar el fiado.");
      void hapticError();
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
      setNotice(`${paid.customer_name} quedó saldado.`);
      void hapticSuccess();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cobrar el fiado.");
      void hapticError();
    }
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: space[16], gap: space[12] }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}>
        <Title>Fiados</Title>
        {error && !loading ? <ErrorState message={error} onRetry={() => void onRefresh()} /> : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}
        {loading ? <SkeletonList count={4} accessibilityLabel="Cargando fiados" /> : null}
        {!loading && credits.length === 0 ? (
          <EmptyState title="Sin fiados" message="Cuando alguien quede a deber, regístralo aquí." />
        ) : null}
        {!loading
          ? credits.map((credit) => (
              <Card key={credit.id}>
                <Text style={[typography.label, { fontFamily: fontFamily.semibold, color: color.ink }]}>
                  {credit.customer_name}
                </Text>
                <Muted>{`${formatCents(credit.amount_cents)} · vence ${credit.due_date} · ${creditStatusLabel(credit.status)}`}</Muted>
                {isCreditPending(credit.status) ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
                    <ActionButton label="Cobrar efectivo" onPress={() => pay(credit.id, "cash")} />
                    <ActionButton tone="outline" label="Cobrar CoDi" onPress={() => pay(credit.id, "codi")} />
                  </View>
                ) : null}
              </Card>
            ))
          : null}
        <Text style={[typography.caption, { color: color.muted }]}>
          Solo anota una deuda (sin productos ni stock). Para vender a fiado usa Vender → Fiado.
        </Text>
        <Field label="Cliente" value={customer} onChangeText={setCustomer} />
        <Field label="Monto" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <Field label="Vence" value={due} onChangeText={setDue} />
        {stalls.length > 1 ? (
          <View style={{ gap: space[8] }}>
            {stalls.map((stall) => (
              <ActionButton
                key={stall.id}
                tone={stall.id === stallId ? "black" : "outline"}
                label={stall.name}
                onPress={async () => setStallId(stall.id)}
              />
            ))}
          </View>
        ) : null}
        <ActionButton label="Registrar fiado" onPress={createCredit} />
      </ScrollView>
    </Screen>
  );
}
