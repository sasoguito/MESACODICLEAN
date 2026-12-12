type SellableCatalogProduct = {
  price_cents: number;
  name: string;
  is_available: boolean;
  archived_at?: string | null;
};

/** Products shown in Vender must be active and available (keep visible $0.01 demo SKUs). */
export function isSellableCatalogProduct(product: SellableCatalogProduct): boolean {
  if (product.archived_at || !product.is_available) return false;
  const name = product.name.trim().toLowerCase().replace(/\s+/g, " ");
  if (name === "prueba auditoría" || name === "prueba auditoria" || name === "prueba codi") {
    return false;
  }
  return true;
}

export function sellableCatalogProducts<T extends SellableCatalogProduct>(
  products: readonly T[],
): T[] {
  return products.filter(isSellableCatalogProduct);
}
