/** Acción de teclado en la hoja de cobro según el estado de pago. */
export type PaySheetPaymentState = "choosing_method" | "capturing_cash" | "codi_pending";

export type PaySheetKeyResult = "back_to_cart" | "confirm_cancel";

/**
 * Escape: vuelve al carrito al elegir método o capturar efectivo.
 * Con CoDi pendiente no cancela en silencio: pide confirmación (mismo flujo que Cancelar).
 */
export function paySheetKeyAction(
  key: string,
  paymentState: PaySheetPaymentState,
): PaySheetKeyResult | null {
  if (key !== "Escape") return null;
  if (paymentState === "codi_pending") return "confirm_cancel";
  return "back_to_cart";
}
