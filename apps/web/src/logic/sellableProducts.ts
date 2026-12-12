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

type OwnerCatalogProduct = {
  is_available: boolean;
  archived_at?: string | null;
};

export function isHiddenOwnerProduct(product: OwnerCatalogProduct): boolean {
  return !product.is_available || Boolean(product.archived_at);
}

export function ownerCatalogProducts<T extends OwnerCatalogProduct>(
  products: readonly T[],
  showHidden = false,
): T[] {
  return products.filter((product) => showHidden || !isHiddenOwnerProduct(product));
}
