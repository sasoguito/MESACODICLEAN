export type BootError = {
  status: number;
  code: string;
};

export type BootDecision =
  | { action: "use_cache" }
  | { action: "clear_and_login" }
  | { action: "offline_retry" };

/** Decides qué hacer cuando `mesa.me()` falla en el arranque (tras el refresh interno de `api`). */
export function decideBootFailure(error: BootError, hasCache: boolean): BootDecision {
  if (error.status === 401) {
    return { action: "clear_and_login" };
  }
  const transient =
    error.code === "RED" ||
    error.code === "TIMEOUT" ||
    error.status === 0 ||
    error.status >= 500;
  if (transient) {
    return hasCache ? { action: "use_cache" } : { action: "offline_retry" };
  }
  return hasCache ? { action: "use_cache" } : { action: "offline_retry" };
}
