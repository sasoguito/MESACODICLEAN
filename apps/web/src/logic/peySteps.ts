/** Etiquetas cortas para los ítems de `codiReadiness().missing`. */
const MISSING_LABEL: Record<string, string> = {
  "Falta la API key": "API key",
  "Falta la CLABE": "CLABE",
  "Falta el secreto del webhook": "webhook",
};

function joinEs(parts: string[]): string {
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0]!;
  if (parts.length === 2) return `${parts[0]} y ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}`;
}

function labelFor(item: string): string {
  return MISSING_LABEL[item] ?? item;
}

/**
 * Resumen de pasos Pey pendientes a partir de `codiReadiness().missing`.
 * Ej.: "Te faltan 3 pasos: API key, CLABE y webhook" / "Te falta 1 paso: …" / "CoDi listo".
 */
export function peyStepsSummary(missing: string[]): string {
  if (missing.length === 0) return "CoDi listo";
  const list = joinEs(missing.map(labelFor));
  if (missing.length === 1) return `Te falta 1 paso: ${list}`;
  return `Te faltan ${missing.length} pasos: ${list}`;
}
