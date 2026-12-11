/** Decide si Escape/Enter deben cerrar o confirmar una Sheet en web. */
export function sheetKeyAction(
  key: string,
  opts: { hasPrimary: boolean; targetTag?: string; contentEditable?: boolean },
): "close" | "primary" | null {
  if (key === "Escape") return "close";
  if (key !== "Enter" || !opts.hasPrimary) return null;
  const tag = (opts.targetTag ?? "").toLowerCase();
  if (tag === "textarea" || opts.contentEditable) return null;
  return "primary";
}

/** Solo al cerrar la hoja (true → false) se restaura el foco al opener. */
export function shouldRestoreFocus(prevVisible: boolean, nextVisible: boolean): boolean {
  return prevVisible && !nextVisible;
}
