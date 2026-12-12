import { router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, useWindowDimensions, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import { useSession } from "@/auth/session";
import { paySheetKeyAction, shouldIgnorePaySheetKey } from "@/features/sell/paySheetKeys";
import {
  codiReadiness,
  codiUnavailableCopy,
  decideCodiAvailability,
  getEmployeeCodiBlockedUntil,
  type CodiReadiness,
} from "@/logic/codiReadiness";
import { formatCents, pesosToCents } from "@/logic/money";
import { addDaysYmd, mxYmd } from "@/logic/salesPeriod";
import { rules } from "@/logic/rules";
import { ActionButton, Field, Segments } from "@/ui/ui";
import { Money } from "@/ui/Money";
import { color, fontFamily, radius, size, space, type as typography } from "@/ui/theme";

type PayMethod = "efectivo" | "codi" | "fiado";

type CacheEntry = {
  at: number;
  readiness: CodiReadiness | null;
  onboardingErrorStatus: number | null;
};
let readinessCache: CacheEntry | null = null;
const CACHE_MS = 60_000;

function readCache(now: number): CacheEntry | null {
  if (!readinessCache) return null;
  if (now - readinessCache.at >= CACHE_MS) return null;
  return readinessCache;
}

export function PaySheet({
  total,
  received,
  onChangeReceived,
  onChargeCash,
  onChargeCodi,
  onChargeCredit,
  onBack,
  codiBlockNonce = 0,
}: {
  total: number;
  received: string;
  onChangeReceived: (value: string) => void;
  onChargeCash: () => void | Promise<void>;
  onChargeCodi: () => void | Promise<void>;
  onChargeCredit: (input: {
    customer_name: string;
    due_date: string;
    customer_phone?: string;
  }) => void | Promise<void>;
  /** Cierra la hoja sin vaciar el carrito ni tocar la clave de idempotencia. */
  onBack: () => void;
  /** Se incrementa tras un fallo CoDi para re-evaluar el cooldown. */
  codiBlockNonce?: number;
}) {
  const { profile } = useSession();
  const { width } = useWindowDimensions();
  const desktop = width >= 768;
  const sheetGap = desktop ? space[8] : space[12];
  const blockPad = desktop ? space[8] : space[12];
  const role = profile?.user.role ?? "employee";
  const isOwner = role === "owner";
  const businessCodiReady = profile?.business.codi_ready;
  const businessPeyStatus = profile?.business.pey_status;
  const profileSettlesCodi =
    businessCodiReady === true ||
    businessPeyStatus === "ready" ||
    businessPeyStatus === "pending_clabe" ||
    businessPeyStatus === "disconnected";
  const [method, setMethod] = useState<PayMethod>("efectivo");
  const [creditName, setCreditName] = useState("");
  const [creditPhone, setCreditPhone] = useState("");
  const [creditDue, setCreditDue] = useState(() => addDaysYmd(mxYmd(), 1));
  const [creditError, setCreditError] = useState("");
  const [readiness, setReadiness] = useState<CodiReadiness | null>(null);
  const [onboardingErrorStatus, setOnboardingErrorStatus] = useState<number | null>(null);
  const [checking, setChecking] = useState(!profileSettlesCodi);
  const [fetchNonce, setFetchNonce] = useState(0);
  // codiBlockNonce fuerza re-render tras un fallo; leemos el bloqueo en módulo.
  const cooldownUntil = codiBlockNonce >= 0 ? getEmployeeCodiBlockedUntil() : 0;

  function retryOnboarding() {
    readinessCache = null;
    setChecking(true);
    setOnboardingErrorStatus(null);
    setReadiness(null);
    setFetchNonce((n) => n + 1);
  }

  // Escape en web: captura + ref estable (onBack suele ser inline en vender.tsx).
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const paymentState = method === "efectivo" ? "capturing_cash" : "choosing_method";
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnorePaySheetKey(event)) return;
      const action = paySheetKeyAction(event.key, paymentState);
      if (action !== "back_to_cart") return;
      event.preventDefault();
      onBackRef.current();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [method]);

  function submitCredit() {
    const name = creditName.trim();
    if (name.length < 2) {
      setCreditError("Escribe el nombre de quien queda a deber.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(creditDue)) {
      setCreditError("La fecha es AAAA-MM-DD.");
      return;
    }
    setCreditError("");
    void onChargeCredit({
      customer_name: name,
      due_date: creditDue,
      customer_phone: creditPhone.trim() || undefined,
    });
  }

  useEffect(() => {
    let alive = true;

    // B11: pey_status / codi_ready listos en el perfil → no hace falta onboarding.
    if (profileSettlesCodi) {
      const id = requestAnimationFrame(() => {
        if (!alive) return;
        setReadiness(codiReadiness(null, profile?.business));
        setOnboardingErrorStatus(null);
        setChecking(false);
      });
      return () => {
        alive = false;
        cancelAnimationFrame(id);
      };
    }

    const apply = (entry: CacheEntry) => {
      if (!alive) return;
      setReadiness(entry.readiness);
      setOnboardingErrorStatus(entry.onboardingErrorStatus);
      setChecking(false);
    };

    const cached = readCache(Date.now());
    if (cached) {
      const id = requestAnimationFrame(() => apply(cached));
      return () => {
        alive = false;
        cancelAnimationFrame(id);
      };
    }

    void mesa
      .onboarding()
      .then((status) => {
        const next = codiReadiness(status, profile?.business);
        const entry: CacheEntry = {
          at: Date.now(),
          readiness: next,
          onboardingErrorStatus: null,
        };
        readinessCache = entry;
        apply(entry);
      })
      .catch((err: unknown) => {
        const status = err instanceof ApiError ? err.status : 0;
        const entry: CacheEntry = {
          at: Date.now(),
          readiness: null,
          onboardingErrorStatus: status,
        };
        readinessCache = entry;
        apply(entry);
      });

    return () => {
      alive = false;
    };
  }, [profileSettlesCodi, profile?.business, fetchNonce]);

  const decision = decideCodiAvailability({
    role,
    businessCodiReady,
    businessPeyStatus,
    readiness,
    onboardingErrorStatus: readiness ? null : onboardingErrorStatus,
    cooldownUntil,
  });

  const networkUnknown = decision.reason === "network_unknown";
  const codiBlocked =
    !decision.available && decision.reason !== "network_unknown" && decision.reason !== "pending";

  const receivedCents = pesosToCents(received);
  const change = receivedCents !== null && receivedCents >= total ? receivedCents - total : null;
  const exactPesos = (total / 100).toFixed(total % 100 === 0 ? 0 : 2);

  return (
    <View style={{ gap: sheetGap }}>
      <Money
        cents={total}
        size={desktop ? "h2" : "display"}
        accessibilityLabel={`Total ${formatCents(total)}`}
      />
      <Segments
        value={method}
        options={[
          { id: "efectivo", label: "Efectivo" },
          { id: "codi", label: "CoDi" },
          { id: "fiado", label: "Fiado" },
        ]}
        onChange={setMethod}
      />

      {method === "efectivo" ? (
        <>
          <View
            style={{
              gap: space[8],
              padding: blockPad,
              borderRadius: radius.card,
              borderWidth: 1,
              borderColor: color.line,
              backgroundColor: color.surface,
            }}>
            <Field
              label="Efectivo recibido"
              keyboardType="decimal-pad"
              value={received}
              onChangeText={onChangeReceived}
              placeholder={formatCents(total)}
            />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Denominación Exacto"
                onPress={() => onChangeReceived(exactPesos)}
                style={{
                  minHeight: 44,
                  paddingHorizontal: space[12],
                  paddingVertical: desktop ? space[4] : space[8],
                  borderRadius: radius.control,
                  backgroundColor: color.bg,
                  justifyContent: "center",
                }}>
                <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>Exacto</Text>
              </Pressable>
              {rules.cashQuick.map((pesos) => (
                <Pressable
                  key={pesos}
                  accessibilityRole="button"
                  accessibilityLabel={`Denominación ${pesos}`}
                  onPress={() => onChangeReceived(String(Math.max(pesos, Math.ceil(total / 100))))}
                  style={{
                    minHeight: 44,
                    paddingHorizontal: space[12],
                    paddingVertical: desktop ? space[4] : space[8],
                    borderRadius: radius.control,
                    backgroundColor: color.bg,
                    justifyContent: "center",
                  }}>
                  <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>${pesos}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          {change !== null && receivedCents !== null ? (
            <View
              style={{
                gap: space[4],
                padding: blockPad,
                borderRadius: radius.card,
                backgroundColor: color.okSoft,
              }}>
              <Text style={[typography.caption, { color: color.muted }]}>Tu cambio</Text>
              <Text
                accessibilityLabel={`Pagas con ${formatCents(receivedCents)}. Tu cambio es ${formatCents(change)}`}
                style={[typography.h2, typography.money, { color: color.ok, fontFamily: fontFamily.semibold }]}>
                {`Pagas con ${formatCents(receivedCents)} · Tu cambio es ${formatCents(change)}`}
              </Text>
            </View>
          ) : null}
          <ActionButton label={`Cobrar ${formatCents(total)}`} onPress={onChargeCash} />
        </>
      ) : method === "fiado" ? (
        <View style={{ gap: sheetGap }}>
          <Text style={[typography.caption, { color: color.muted }]}>
            No entra efectivo hoy. Queda por cobrar en Fiados.
          </Text>
          <Field
            label="Nombre del cliente"
            value={creditName}
            onChangeText={(value) => {
              setCreditName(value);
              setCreditError("");
            }}
            placeholder="Doña Lupita"
          />
          <Field
            label="Teléfono (opcional)"
            keyboardType="phone-pad"
            value={creditPhone}
            onChangeText={setCreditPhone}
            placeholder="+52 …"
          />
          <Field
            label="Fecha compromiso"
            value={creditDue}
            onChangeText={(value) => {
              setCreditDue(value);
              setCreditError("");
            }}
            placeholder="AAAA-MM-DD"
          />
          {creditError ? (
            <Text style={[typography.caption, { color: color.danger }]}>{creditError}</Text>
          ) : null}
          <ActionButton label={`Anotar fiado ${formatCents(total)}`} onPress={submitCredit} />
        </View>
      ) : (
        <View style={{ gap: sheetGap }}>
          {checking ? (
            <Text style={[typography.caption, { color: color.muted }]}>Revisando CoDi…</Text>
          ) : null}
          {networkUnknown && !checking ? (
            <>
              <Text style={typography.body}>No se pudo consultar Pey</Text>
              <ActionButton tone="outline" label="Reintentar" onPress={retryOnboarding} />
              <ActionButton tone="codi" label="Cobrar con CoDi" disabled={checking} onPress={onChargeCodi} />
            </>
          ) : codiBlocked ? (
            <>
              {decision.reason === "pending_clabe" || readiness?.phase === "pending_clabe" ? (
                <Text style={typography.body}>{codiUnavailableCopy(role, "pending_clabe")}</Text>
              ) : isOwner && readiness && readiness.missing.length > 0 ? (
                <Text style={typography.body}>
                  CoDi no está listo: {readiness.missing.join(" · ")}.
                </Text>
              ) : (
                <Text style={typography.body}>{codiUnavailableCopy(role)}</Text>
              )}
              {isOwner && decision.reason !== "pending_clabe" && readiness?.phase !== "pending_clabe" ? (
                <ActionButton
                  tone="outline"
                  label="Conectar Pey"
                  onPress={() => router.push("/pey" as Href)}
                />
              ) : null}
              <ActionButton tone="codi" label="Cobrar con CoDi" disabled onPress={() => undefined} />
            </>
          ) : (
            <ActionButton tone="codi" label="Cobrar con CoDi" disabled={checking} onPress={onChargeCodi} />
          )}
        </View>
      )}
      <ActionButton tone="outline" label="Volver al carrito" onPress={onBack} />
    </View>
  );
}

/** Altura del botón CoDi queda en theme.size.codiHeight (56). */
export const CODI_BUTTON_HEIGHT = size.codiHeight;
