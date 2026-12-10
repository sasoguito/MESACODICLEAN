import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import { WASTE_REASONS, type CashCutOut, type CreditOut, type ExpenseOut, type ProductOut, type SaleOut, type StallOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { formatCents, isDayOpen, pesosToCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { loadWhatsAppPrefs, waMeUrl } from "@/logic/whatsappPrefs";
import { ActionButton, Banner, Field, Screen, Segments, Title, font } from "@/ui/ui";

type Segment = "ventas" | "fiados" | "merma" | "corte" | "reportes" | "gastos";

export default function SalesScreen() {
  const { profile } = useSession();
  const [segment, setSegment] = useState<Segment>("ventas");
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [stallId, setStallId] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [sales, setSales] = useState<SaleOut[]>([]);
  const [credits, setCredits] = useState<CreditOut[]>([]);
  const [expenses, setExpenses] = useState<ExpenseOut[]>([]);
  const [cuts, setCuts] = useState<CashCutOut[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [customer, setCustomer] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [productId, setProductId] = useState<string | null>(null);
  const [wasteQty, setWasteQty] = useState("1");
  const [reason, setReason] = useState<(typeof WASTE_REASONS)[number]["id"]>("roto");
  const [counted, setCounted] = useState("");
  const [concept, setConcept] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [reportText, setReportText] = useState("");

  const load = useCallback(() => {
    let alive = true;
    setDue((current) => current || new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    Promise.all([mesa.stalls(), mesa.products(), mesa.sales(), mesa.credits(), mesa.expenses(), mesa.cashCuts(), mesa.report()])
      .then(([stallList, productList, saleList, creditList, expenseList, cutList, summary]) => {
        if (!alive) return;
        const active = stallList.filter((stall) => stall.is_active);
        setStalls(active);
        setStallId((current) => current ?? profile?.employee?.default_stall_id ?? active[0]?.id ?? null);
        setProducts(productList);
        setProductId((current) => current ?? productList[0]?.id ?? null);
        setSales(saleList);
        setCredits(creditList);
        setExpenses(expenseList);
        setCuts(cutList);
        setReportText(
          `${formatCents(summary.sales.total_cents)} en ${summary.sales.sales_count} ventas. Gastos ${formatCents(summary.expenses.total_cents)}. Merma ${summary.waste.units} pzas. Utilidad ${formatCents(summary.utility_cents)}.`,
        );
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudieron cargar las ventas.");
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
      setError(err instanceof ApiError ? err.message : "No se pudo anotar el fiado.");
    }
  }

  async function pay(id: string) {
    setError("");
    try {
      const paid = await mesa.payCredit(id);
      setCredits(await mesa.credits());
      setNotice(`${paid.customer_name} quedó en ${paid.status}.`);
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

  async function closeCut() {
    if (!stallId) return setError("No hay puesto.");
    const cents = pesosToCents(counted);
    if (cents === null) return setError("Escribe el efectivo contado.");
    setError("");
    try {
      const sessions = await mesa.sessions(stallId);
      const open = sessions.find(isDayOpen);
      if (!open) return setError("Abre el día en Vender antes del corte.");
      const cut = await mesa.createCashCut({ day_session_id: open.id, counted_cash_cents: cents });
      setCuts(await mesa.cashCuts(stallId));
      setNotice(`Corte ${cut.result}. Diferencia ${formatCents(cut.difference_cents)}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cerrar el corte.");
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
      const summary = await mesa.dailyReport();
      const text = `Corte MESA\n${formatCents(summary.sales.total_cents)} en ${summary.sales.sales_count} ventas\nEfectivo ${formatCents(summary.sales.cash_cents)} · CoDi ${formatCents(summary.sales.codi_cents)}\nGastos ${formatCents(summary.expenses.total_cents)} · Merma ${summary.waste.units} pzas\nUtilidad ${formatCents(summary.utility_cents)}`;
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
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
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
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Banner tone="ok" text={notice} /> : null}
        {segment === "ventas"
          ? sales.map((sale) => (
              <View key={sale.id} style={{ backgroundColor: rules.paper, borderRadius: rules.radius, padding: 14, flexDirection: "row", justifyContent: "space-between" }}>
                <View>
                  <Text style={{ fontFamily: font.semibold, color: rules.ink }}>{sale.folio}</Text>
                  <Text style={{ fontFamily: font.regular, color: rules.muted }}>{sale.payment_method} · {sale.items.length} artículos</Text>
                </View>
                <Text style={{ fontFamily: font.semibold, color: rules.ink }}>{formatCents(sale.total_cents)}</Text>
              </View>
            ))
          : null}
        {segment === "ventas" && sales.length === 0 ? <Banner text="Todavía no hay ventas." /> : null}
        {segment === "fiados" ? (
          <View style={{ gap: 10 }}>
            <Field label="Nombre" value={customer} onChangeText={setCustomer} />
            <Field label="Monto" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
            <Field label="Fecha límite" value={due} onChangeText={setDue} />
            <ActionButton label="Anotar fiado" onPress={createCredit} />
            {credits.map((credit) => (
              <View key={credit.id} style={{ backgroundColor: rules.paper, borderRadius: rules.radius, padding: 12, gap: 8 }}>
                <Text style={{ fontFamily: font.semibold }}>{credit.customer_name}</Text>
                <Text style={{ fontFamily: font.regular, color: rules.muted }}>{formatCents(credit.amount_cents)} · {credit.status} · {credit.due_date}</Text>
                {credit.status !== "paid" ? <ActionButton label="Marcar pagado" onPress={() => pay(credit.id)} /> : null}
              </View>
            ))}
          </View>
        ) : null}
        {segment === "merma" ? (
          <View style={{ gap: 10 }}>
            {products.map((product) => (
              <Pressable key={product.id} accessibilityRole="button" onPress={() => setProductId(product.id)} style={{ padding: 12, borderRadius: 12, backgroundColor: product.id === productId ? rules.ink : rules.paper }}>
                <Text style={{ color: product.id === productId ? rules.paper : rules.ink, fontFamily: font.semibold }}>{product.name}</Text>
              </Pressable>
            ))}
            <Field label="Cantidad" keyboardType="number-pad" value={wasteQty} onChangeText={setWasteQty} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {WASTE_REASONS.map((item) => (
                <Pressable key={item.id} accessibilityRole="button" onPress={() => setReason(item.id)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: item.id === reason ? rules.ink : rules.paper }}>
                  <Text style={{ color: item.id === reason ? rules.paper : rules.ink, fontFamily: font.semibold }}>{item.label}</Text>
                </Pressable>
              ))}
            </View>
            <ActionButton label="Registrar merma" onPress={registerWaste} />
          </View>
        ) : null}
        {segment === "corte" ? (
          <View style={{ gap: 10 }}>
            {cuts.map((cut) => (
              <Text key={cut.id} style={{ fontFamily: font.regular }}>{cut.result} · contado {formatCents(cut.counted_cash_cents)} · diferencia {formatCents(cut.difference_cents)}</Text>
            ))}
            <Field label="Efectivo contado" keyboardType="decimal-pad" value={counted} onChangeText={setCounted} />
            <ActionButton label="Hacer corte" onPress={closeCut} />
          </View>
        ) : null}
        {segment === "reportes" ? (
          <View style={{ gap: 10 }}>
            <Banner text={reportText || "Cargando el reporte de hoy."} />
            <ActionButton label="Compartir corte por WhatsApp" onPress={shareReport} />
          </View>
        ) : null}
        {segment === "gastos" ? (
          <View style={{ gap: 10 }}>
            <Field label="Concepto" value={concept} onChangeText={setConcept} />
            <Field label="Monto" keyboardType="decimal-pad" value={expenseAmount} onChangeText={setExpenseAmount} />
            <ActionButton label="Guardar gasto" onPress={createExpense} />
            {expenses.map((expense) => (
              <Text key={expense.id} style={{ fontFamily: font.regular }}>{expense.concept} · {formatCents(expense.amount_cents)}</Text>
            ))}
          </View>
        ) : null}
        {stalls.length === 0 ? <Banner text="Crea el puesto al registrar el negocio." /> : null}
      </ScrollView>
    </Screen>
  );
}
