/**
 * Product archive (soft-delete via archived_at).
 * Live on mesa-api after MESA #23 (B9) deploy on Render.
 */
export const PRODUCT_ARCHIVE_SUPPORTED = true;

/** True when `id` is absent from the list returned after a delete/archive. */
export function productRemoved(
  listAfter: { id: string }[],
  id: string,
): boolean {
  return !listAfter.some((item) => item.id === id);
}
