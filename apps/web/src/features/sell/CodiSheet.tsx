import { useEffect, useRef, useState } from "react";
import { Image, Platform, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { PaymentIntentOut } from "@/api/types";
import {
  formatCountdown,
  intentNeedsReconcile,
  isIntentExpired,
  isIntentPaid,
  isNetworkishError,
  msUntilExpiry,
  normalizeCodiStatus,
} from "@/features/sell/codiStatus";
import { PagoConfirmadoCard } from "@/features/sell/PagoConfirmadoCard";
import { paySheetKeyAction, shouldIgnorePaySheetKey } from "@/features/sell/paySheetKeys";
import { formatCents } from "@/logic/money";
import { qrStringToDataUrl } from "@/logic/qrDataUrl";
import { Sheet } from "@/ui/Sheet";
import { ActionButton, Banner, font } from "@/ui/ui";
import { color, fontFamily, space, type as typography } from "@/ui/theme";

const MX = "America/Mexico_City";

function formatExpiresLocal(iso: string | null | undefined): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString("es-MX", {
      timeZone: MX,
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

const POLL_MS = 3000;
const MAX_NETWORK_FAILS = 3;

export function CodiSheet({
  intent,
  onIntentUpdated,
  onPaid,
  onCancel,
  onRenewQr,
}: {
  intent: PaymentIntentOut;
  onIntentUpdated: (intent: PaymentIntentOut) => void;
  onPaid: (intent: PaymentIntentOut) => void | Promise<void>;
  onCancel: () => void;
  onRenewQr: () => void | Promise<void>;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [networkBlocked, setNetworkBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const failCount = useRef(0);
  const inFlight = useRef(false);
  const intentRef = useRef(intent);
  const onIntentUpdatedRef = useRef(onIntentUpdated);
  const onPaidRef = useRef(onPaid);

  useEffect(() => {
    intentRef.current = intent;
  }, [intent]);

  useEffect(() => {
    onIntentUpdatedRef.current = onIntentUpdated;
    onPaidRef.current = onPaid;
  }, [onIntentUpdated, onPaid]);

  // Prefer rendering from qr_string (Pey OpenAPI); fall back to provider image.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let next: string | null = null;
      if (intent.qr_string) {
        next = await qrStringToDataUrl(intent.qr_string);
      }
      if (!next && intent.qr_image_base64) {
        const raw = intent.qr_image_base64;
        next = raw.startsWith("data:") ? raw : `data:image/png;base64,${raw}`;
      }
      if (!cancelled) setQrDataUrl(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [intent.id, intent.qr_string, intent.qr_image_base64]);

  const expired = isIntentExpired(intent, now);
  const paid = isIntentPaid(intent);
  const needsReconcile = intentNeedsReconcile(intent);
  const uiStatus = paid
    ? "paid"
    : expired
      ? "expired"
      : needsReconcile
        ? "needs_reconcile"
        : normalizeCodiStatus(intent.status);
  const msLeft = msUntilExpiry(intent.expires_at, now);
  const countdown = msLeft === null ? null : formatCountdown(msLeft);
  const stopReason = paid || expired || uiStatus === "expired" || uiStatus === "needs_reconcile";

  async function verifyOnce(): Promise<"ok" | "network" | "fatal"> {
    if (inFlight.current) return "ok";
    inFlight.current = true;
    try {
      const checked = await mesa.verifyIntent(intentRef.current.id);
      failCount.current = 0;
      setNetworkBlocked(false);
      setLocalError("");
      onIntentUpdatedRef.current(checked);
      if (isIntentPaid(checked)) {
        await onPaidRef.current(checked);
      }
      return "ok";
    } catch (error) {
      if (isNetworkishError(error)) {
        failCount.current += 1;
        if (failCount.current >= MAX_NETWORK_FAILS) {
          setNetworkBlocked(true);
        }
        return "network";
      }
      setLocalError(error instanceof ApiError ? error.message : "No se pudo verificar CoDi.");
      return "fatal";
    } finally {
      inFlight.current = false;
    }
  }

  // Cuenta regresiva mm:ss — siempre limpia el intervalo al desmontar.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Escape con CoDi pendiente: captura + confirmación (no cancela en silencio).
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    if (confirmCancelOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnorePaySheetKey(event)) return;
      const action = paySheetKeyAction(event.key, "codi_pending");
      if (action !== "confirm_cancel") return;
      event.preventDefault();
      setConfirmCancelOpen(true);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [confirmCancelOpen]);

  // Polling cada 3 s mientras pending; limpia en paid, expired, cancel (desmontaje) y bloqueo de red.
  useEffect(() => {
    if (stopReason || networkBlocked) return;

    let cancelled = false;
    const timer = setInterval(() => {
      void (async () => {
        if (cancelled) return;
        const current = intentRef.current;
        if (isIntentPaid(current) || isIntentExpired(current, Date.now())) return;
        // Status desconocidos → pending (seguir poll). Ver comentario en codiStatus.ts.
        const result = await verifyOnce();
        if (cancelled) return;
        if (result === "network" && failCount.current >= MAX_NETWORK_FAILS) {
          // networkBlocked state corta este effect en el siguiente render.
        }
      })();
    }, POLL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [intent.id, stopReason, networkBlocked]);

  async function manualVerify() {
    setBusy(true);
    setLocalError("");
    try {
      await verifyOnce();
    } finally {
      setBusy(false);
    }
  }

  async function resumePolling() {
    failCount.current = 0;
    setNetworkBlocked(false);
    setLocalError("");
    setBusy(true);
    try {
      await verifyOnce();
    } finally {
      setBusy(false);
    }
  }

  const expiresLocal = formatExpiresLocal(intent.expires_at);

  return (
    <View style={{ alignItems: "center", gap: space[8] }}>
      {paid || uiStatus === "paid" ? (
        <PagoConfirmadoCard intent={intent} />
      ) : (
        <>
          <Text style={[typography.h2, { fontFamily: fontFamily.semibold, color: color.ink }]}>
            {formatCents(intent.amount_cents)}
          </Text>
          {qrDataUrl ? (
            <Image
              source={{ uri: qrDataUrl }}
              style={{ width: 240, height: 240, borderRadius: 12 }}
              accessibilityLabel="Código QR CoDi"
            />
          ) : (
            <Text selectable style={{ fontFamily: font.regular }}>
              {intent.qr_string}
            </Text>
          )}
        </>
      )}

      {paid || uiStatus === "paid" ? null : expired || uiStatus === "expired" ? (
        <Banner tone="error" text="El QR venció" />
      ) : uiStatus === "needs_reconcile" ? (
        <>
          <Text style={[typography.label, { color: color.ink, textAlign: "center" }]}>
            Pago recibido, falta conciliar
          </Text>
          <Banner
            tone="error"
            text="Avisa al dueño: el pago llegó con monto distinto o sin stock. Revisa Ventas → Por conciliar."
          />
        </>
      ) : (
        <View style={{ gap: space[4], alignItems: "center" }}>
          <Text style={[typography.label, { color: color.ink, textAlign: "center" }]}>
            {countdown ? `Esperando el pago… ${countdown}` : "Esperando el pago…"}
          </Text>
          {expiresLocal ? (
            <Text style={[typography.caption, { color: color.muted, textAlign: "center" }]}>
              Expira {expiresLocal}
            </Text>
          ) : null}
        </View>
      )}

      {networkBlocked ? <Banner tone="error" text="Sin conexión, seguimos intentando" /> : null}
      {localError ? <Banner tone="error" text={localError} /> : null}

      {paid || uiStatus === "paid" ? null : expired || uiStatus === "expired" ? (
        <ActionButton label="Generar nuevo QR" onPress={() => void onRenewQr()} />
      ) : uiStatus === "needs_reconcile" ? null : (
        <ActionButton label={busy ? "Verificando…" : "Ya pagué, verificar"} onPress={() => void manualVerify()} />
      )}

      {networkBlocked && !paid ? (
        <ActionButton tone="outline" label="Reintentar" onPress={() => void resumePolling()} />
      ) : null}

      {paid || uiStatus === "paid" ? null : (
        <ActionButton tone="outline" label="Cancelar" onPress={() => setConfirmCancelOpen(true)} />
      )}

      <Sheet
        visible={confirmCancelOpen}
        onClose={() => setConfirmCancelOpen(false)}
        onEnter={() => {
          setConfirmCancelOpen(false);
          onCancel();
        }}
        title="Cancelar cobro"
        accessibilityLabel="Confirmar cancelar cobro CoDi">
        <Text style={typography.body}>El QR deja de mostrarse. El carrito se queda igual.</Text>
        <ActionButton
          tone="danger"
          label="Cancelar cobro"
          onPress={() => {
            setConfirmCancelOpen(false);
            onCancel();
          }}
        />
        <ActionButton tone="outline" label="Seguir esperando" onPress={() => setConfirmCancelOpen(false)} />
      </Sheet>
    </View>
  );
}
