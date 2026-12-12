/** Hide penny / audit SKUs that should never appear in Vender. */
export function isSellableCatalogProduct(product: {
  price_cents: number;
  name: string;
  archived_at?: string | null;
}): boolean {
  if (product.archived_at) return false;
  if (product.price_cents < 100) return false;
  const name = product.name.trim().toLowerCase().replace(/\s+/g, " ");
  if (name === "prueba auditoría" || name === "prueba auditoria" || name === "prueba codi") {
    return false;
  }
  return true;
}
