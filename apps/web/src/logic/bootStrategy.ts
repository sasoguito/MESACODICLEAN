/** Tras este tiempo de arranque, avisamos que el servidor (Render free) puede estar despertando. */
export const BOOT_WAKING_AFTER_MS = 4_000;
/** Tras este tiempo ofrecemos reintentar el arranque. */
export const BOOT_RETRY_AFTER_MS = 25_000;

/**
 * Mensaje de arranque según milisegundos desde que se montó la pantalla de boot.
 * No depende de fuentes ni de `warmUp`: esas condiciones ocultaban "Despertando…" indefinidamente.
 */
export function bootMessage(elapsedMs: number): string {
  if (elapsedMs >= BOOT_WAKING_AFTER_MS) {
    return "Despertando el servidor, puede tardar unos segundos";
  }
  return "Cargando MESA…";
}

/** A los 25 s el arranque ofrece "Reintentar". */
export function bootShowRetry(elapsedMs: number): boolean {
  return elapsedMs >= BOOT_RETRY_AFTER_MS;
}
