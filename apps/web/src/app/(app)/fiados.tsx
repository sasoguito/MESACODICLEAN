import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { CreditOut, StallOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { formatCents, pesosToCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ActionButton, Banner, Card, Field, Muted, Screen, Title, font } from "@/ui/ui";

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

  const load = useCallback(() => {
    let alive = true;
    setDue((current) => current || new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    Promise.all([mesa.credits(), mesa.stalls()])
      .then(([creditList, stallList]) => {
        if (!alive) return;
        setCredits(creditList);
        const active = stallList.filter((stall) => stall.is_active);
        setStalls(active);
        setStallId((current) => current ?? profile?.employee?.default_stall_id ?? active[0]?.id ?? null);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudieron cargar los fiados.");
      });
    return () => {
      alive = false;
    };
  }, [profile?.employee?.default_stall_id]);

  useFocusEffect(load);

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
      setError(err instanceof ApiError ? err.message : "No se pudo registrar el fiado.");
    }
  }

  async function pay(id: string) {
    setError("");
    try {
      const paid = await mesa.payCredit(id);
      setCredits(await mesa.credits());
      setNotice(`${paid.customer_name} quedó saldado.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cobrar el fiado.");
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Title>Fiados</Title>
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Banner tone="ok" text={notice} /> : null}
        {credits.map((credit) => (
          <Card key={credit.id}>
            <Text style={{ fontFamily: font.semibold, fontSize: 16, color: rules.ink }}>{credit.customer_name}</Text>
            <Muted>{`${formatCents(credit.amount_cents)} · vence ${credit.due_date} · ${credit.status}`}</Muted>
            {credit.status === "pending" ? (
              <ActionButton tone="outline" label="Marcar pagado" onPress={() => pay(credit.id)} />
            ) : null}
          </Card>
        ))}
        <Field label="Cliente" value={customer} onChangeText={setCustomer} />
        <Field label="Monto" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <Field label="Vence" value={due} onChangeText={setDue} />
        {stalls.length > 1 ? (
          <View style={{ gap: 8 }}>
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
