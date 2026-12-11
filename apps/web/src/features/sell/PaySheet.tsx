import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import { useSession } from "@/auth/session";
import { paySheetKeyAction } from "@/features/sell/paySheetKeys";
import { codiReadiness, type CodiReadiness } from "@/logic/codiReadiness";
import { formatCents, pesosToCents } from "@/logic/money";
import { rules } from "@/logic/rules";
import { ActionButton, Field, Segments } from "@/ui/ui";
import { Money } from "@/ui/Money";
import { color, fontFamily, radius, size, space, type as typography } from "@/ui/theme";

type PayMethod = "efectivo" | "codi";

type CacheEntry = { at: number; readiness: CodiReadiness; unknown: boolean };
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
  onBack,
}: {
  total: number;
  received: string;
  onChangeReceived: (value: string) => void;
  onChargeCash: () => void | Promise<void>;
  onChargeCodi: () => void | Promise<void>;
  /** Cierra la hoja sin vaciar el carrito ni tocar la clave de idempotencia. */
  onBack: () => void;
}) {
  const { profile } = useSession();
  const isOwner = profile?.user.role === "owner";
  const [method, setMethod] = useState<PayMethod>("efectivo");
  const [readiness, setReadiness] = useState<CodiReadiness | null>(null);
  const [codiUnknown, setCodiUnknown] = useState(false);
  const [checking, setChecking] = useState(true);

  // Escape en web: misma acción que "Volver al carrito" (método o efectivo).
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const paymentState = method === "efectivo" ? "capturing_cash" : "choosing_method";
    const onKeyDown = (event: KeyboardEvent) => {
      const action = paySheetKeyAction(event.key, paymentState);
      if (action !== "back_to_cart") return;
      event.preventDefault();
      onBack();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [method, onBack]);

  useEffect(() => {
    let alive = true;
    const apply = (entry: CacheEntry) => {
      if (!alive) return;
      setReadiness(entry.readiness);
      setCodiUnknown(entry.unknown);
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
        const next = codiReadiness(status);
        const entry: CacheEntry = { at: Date.now(), readiness: next, unknown: false };
        readinessCache = entry;
        apply(entry);
      })
      .catch((err: unknown) => {
        // 403 (empleado sin acceso) o red: no bloquear CoDi.
        const allow =
          !(err instanceof ApiError) ||
          err.status === 403 ||
          err.status === 0 ||
          err.code === "RED" ||
          err.code === "TIMEOUT";
        const entry: CacheEntry = allow
          ? { at: Date.now(), readiness: { ready: true, missing: [] }, unknown: true }
          : { at: Date.now(), readiness: codiReadiness(null), unknown: false };
        readinessCache = entry;
        apply(entry);
      });

    return () => {
      alive = false;
    };
  }, []);

  const receivedCents = pesosToCents(received);
  const change = receivedCents !== null && receivedCents >= total ? receivedCents - total : null;
  const exactPesos = (total / 100).toFixed(total % 100 === 0 ? 0 : 2);
  const codiBlocked = Boolean(readiness && !readiness.ready && !codiUnknown);

  return (
    <View style={{ gap: space[12] }}>
      <Money cents={total} size="display" accessibilityLabel={`Total ${formatCents(total)}`} />
      <Segments
        value={method}
        options={[
          { id: "efectivo", label: "Efectivo" },
          { id: "codi", label: "CoDi" },
        ]}
        onChange={setMethod}
      />

      {method === "efectivo" ? (
        <>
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
                paddingHorizontal: space[12],
                paddingVertical: space[8],
                borderRadius: radius.control,
                backgroundColor: color.surface,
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
                  paddingHorizontal: space[12],
                  paddingVertical: space[8],
                  borderRadius: radius.control,
                  backgroundColor: color.surface,
                }}>
                <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>${pesos}</Text>
              </Pressable>
            ))}
          </View>
          {change !== null ? (
            <Text
              accessibilityLabel={`Cambio ${formatCents(change)}`}
              style={[typography.h2, typography.money, { color: color.ok }]}>
              {`Cambio ${formatCents(change)}`}
            </Text>
          ) : null}
          <ActionButton label={`Cobrar ${formatCents(total)}`} onPress={onChargeCash} />
        </>
      ) : (
        <View style={{ gap: space[12] }}>
          {checking ? (
            <Text style={[typography.caption, { color: color.muted }]}>Revisando CoDi…</Text>
          ) : null}
          {codiBlocked ? (
            <>
              <Text style={typography.body}>
                CoDi no está listo: {readiness?.missing.join(" · ")}.
              </Text>
              {isOwner ? (
                <ActionButton
                  tone="outline"
                  label="Conectar Pey"
                  onPress={() => router.push("/pey" as Href)}
                />
              ) : (
                <Text style={[typography.caption, { color: color.muted }]}>
                  El dueño aún no conectó CoDi.
                </Text>
              )}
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
