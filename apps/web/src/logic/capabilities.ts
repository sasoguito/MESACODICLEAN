/**
 * Product archive (hard remove from catalog).
 * Becomes `true` when backend archives products (B9) instead of only deactivating (Agotado).
 */
export const PRODUCT_ARCHIVE_SUPPORTED = false;

/** True when `id` is absent from the list returned after a delete/archive. */
export function productRemoved(
  listAfter: { id: string }[],
  id: string,
): boolean {
  return !listAfter.some((item) => item.id === id);
}
