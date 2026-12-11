/** Español sencillo: 0 y 2+ usan plural; 1 usa singular. */
export function pluralize(n: number, singular: string, plural: string): string {
  return n === 1 ? singular : plural;
}

/** Etiqueta de existencias sumadas: un puesto → "N"; varios → "N en total". */
export function formatStockLabel(quantity: number, stallCount: number): string {
  if (stallCount <= 1) return String(quantity);
  return `${quantity} en total`;
}
