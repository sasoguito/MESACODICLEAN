/** Campos mínimos para deduplicar avisos del Buzón. */
export type DedupeNotification = {
  id: string;
  trigger: string;
  title: string;
  body: string;
  created_at: string;
};

const DEFAULT_WINDOW_MS = 5 * 60 * 1000;

/** Clave de duplicado: tipo + texto (producto/puesto suelen ir en title/body). */
export function notificationDedupeKey(item: Pick<DedupeNotification, "trigger" | "title" | "body">): string {
  return `${item.trigger}\u0000${item.title}\u0000${item.body}`;
}

/**
 * Quita avisos repetidos: misma clave dentro de `windowMs`, conserva el más reciente.
 * Origen típico: el servidor emite el mismo stock-out más de una vez.
 */
export function dedupeNotifications<T extends DedupeNotification>(
  items: T[],
  windowMs = DEFAULT_WINDOW_MS,
): T[] {
  const newestFirst = [...items].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id),
  );
  const kept: T[] = [];
  for (const item of newestFirst) {
    const key = notificationDedupeKey(item);
    const at = Date.parse(item.created_at);
    const isDup = kept.some((other) => {
      if (notificationDedupeKey(other) !== key) return false;
      return Math.abs(Date.parse(other.created_at) - at) <= windowMs;
    });
    if (!isDup) kept.push(item);
  }
  return kept;
}
