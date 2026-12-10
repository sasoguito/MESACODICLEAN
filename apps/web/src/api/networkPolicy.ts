export const DEFAULT_TIMEOUT_MS = 20_000;
export const AUTH_FIRST_TIMEOUT_MS = 60_000;
export const GET_RETRY_DELAY_MS = 1_500;
export const WARMUP_BANNER_AFTER_MS = 4_000;

export function isAuthPath(path: string): boolean {
  return path.includes("/auth/");
}

/** 60 s solo en la primera llamada a `/auth/*` de la sesión; el resto 20 s. */
export function timeoutMsFor(path: string, authFirstCallPending: boolean): number {
  if (authFirstCallPending && isAuthPath(path)) return AUTH_FIRST_TIMEOUT_MS;
  return DEFAULT_TIMEOUT_MS;
}

export function isIdempotentGet(method: string): boolean {
  return method.toUpperCase() === "GET";
}

export function isRetriableTransportError(error: { code?: string; status?: number }): boolean {
  if (error.code === "RED" || error.code === "TIMEOUT") return true;
  if (typeof error.status === "number" && error.status >= 500) return true;
  return false;
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String(error.name) : "";
  if (name === "AbortError") return true;
  const message = "message" in error ? String(error.message).toLowerCase() : "";
  return message.includes("aborted") || message.includes("abort");
}
