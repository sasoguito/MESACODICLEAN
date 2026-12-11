import type { PaymentIntentOut } from "@/api/types";

/**
 * Status de payment intents: el OpenAPI los tipa como `string` libre.
 * `mismatch` / `por_conciliar` → needs_reconcile (pago llegó, falta conciliar).
 * Desconocidos → `pending` para seguir el polling.
 */
export type CodiUiStatus = "pending" | "paid" | "expired" | "needs_reconcile";

export function normalizeCodiStatus(status: string): CodiUiStatus {
  const value = status.trim().toLowerCase();
  if (value === "paid" || value === "succeeded" || value === "completed") return "paid";
  if (value === "expired" || value === "timeout") return "expired";
  if (value === "mismatch" || value === "por_conciliar") return "needs_reconcile";
  // pending, created, waiting, processing, unknown…
  return "pending";
}

export function isIntentPaid(intent: Pick<PaymentIntentOut, "status" | "paid_at" | "sale_status">): boolean {
  const saleStatus = (intent.sale_status || "").toLowerCase();
  if (saleStatus === "por_conciliar") return false;
  if (normalizeCodiStatus(intent.status) === "needs_reconcile") return false;
  if (intent.paid_at) return true;
  if (saleStatus === "paid") return true;
  return normalizeCodiStatus(intent.status) === "paid";
}

export function intentNeedsReconcile(
  intent: Pick<PaymentIntentOut, "status" | "sale_status">,
): boolean {
  if (normalizeCodiStatus(intent.status) === "needs_reconcile") return true;
  return (intent.sale_status || "").toLowerCase() === "por_conciliar";
}

export function isIntentExpired(
  intent: Pick<PaymentIntentOut, "status" | "expires_at">,
  nowMs: number,
): boolean {
  if (normalizeCodiStatus(intent.status) === "expired") return true;
  if (!intent.expires_at) return false;
  const ends = Date.parse(intent.expires_at);
  if (Number.isNaN(ends)) return false;
  return ends <= nowMs;
}

/** mm:ss; nunca negativo. */
export function formatCountdown(msLeft: number): string {
  const totalSec = Math.max(0, Math.ceil(msLeft / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function msUntilExpiry(expiresAt: string | null | undefined, nowMs: number): number | null {
  if (!expiresAt) return null;
  const ends = Date.parse(expiresAt);
  if (Number.isNaN(ends)) return null;
  return ends - nowMs;
}

export function isNetworkishError(error: unknown): boolean {
  if (!error || typeof error !== "object") return true;
  const status = "status" in error ? Number(error.status) : NaN;
  const code = "code" in error ? String(error.code) : "";
  if (status === 0) return true;
  if (code === "RED" || code === "TIMEOUT") return true;
  if (status >= 500) return true;
  return false;
}
