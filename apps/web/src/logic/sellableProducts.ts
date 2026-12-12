/** Products shown in Vender: hide archived and named audit SKUs only (keep $0.01 demo). */
export function isSellableCatalogProduct(product: {
  price_cents: number;
  name: string;
  archived_at?: string | null;
}): boolean {
  if (product.archived_at) return false;
  const name = product.name.trim().toLowerCase().replace(/\s+/g, " ");
  if (name === "prueba auditoría" || name === "prueba auditoria" || name === "prueba codi") {
    return false;
  }
  return true;
}
