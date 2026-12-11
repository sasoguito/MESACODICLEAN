import { capQuantity } from "./stockCap.ts";

export type QuickIncrementResult = {
  nextQty: number;
  capped: boolean;
};

/**
 * Aplica un delta de cantidad (+1 / +5 / +10 / −1) respetando inventario fresco.
 * `capped` es true cuando el tope de stock redujo la cantidad pedida.
 */
export function applyQuickIncrement(
  currentQty: number,
  delta: number,
  availableStock: number | null | undefined,
  stale = false,
): QuickIncrementResult {
  const current = Math.max(0, Math.floor(currentQty));
  const step = Math.trunc(delta);
  const desired = Math.max(0, current + step);
  // Solo topar al subir; bajar nunca reaplica el stock (el carrito puede
  // quedar temporalmente por encima si el inventario bajó en otro puesto).
  if (step <= 0) {
    return { nextQty: desired, capped: false };
  }
  const nextQty = capQuantity(desired, availableStock, stale);
  if (stale || availableStock == null || !Number.isFinite(availableStock)) {
    return { nextQty, capped: false };
  }
  return { nextQty, capped: nextQty < desired };
}
