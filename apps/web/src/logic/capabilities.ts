/**
 * Product archive (soft-delete via archived_at).
 * Backend 16962ae (MESA #23 / B9) supports soft-delete on DELETE /products/{id}.
 */
export const PRODUCT_ARCHIVE_SUPPORTED = true;

/** True when `id` is absent from the list returned after a delete/archive. */
export function productRemoved(
  listAfter: { id: string }[],
  id: string,
): boolean {
  return !listAfter.some((item) => item.id === id);
}
