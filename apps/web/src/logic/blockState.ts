export type BlockState = "loading" | "error" | "empty" | "ready";

/** Estado de un bloque de Supervisar: no pintar números hasta tener respuesta. */
export function blockState(input: {
  loading: boolean;
  error: boolean;
  /** true si ya llegó respuesta (aunque esté vacía). */
  hasData: boolean;
  /** true cuando la respuesta llegó y el contenido está vacío. */
  empty: boolean;
}): BlockState {
  if (input.loading) return "loading";
  if (input.error) return "error";
  if (!input.hasData) return "loading";
  if (input.empty) return "empty";
  return "ready";
}
