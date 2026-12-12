import type { PaymentIntentOut, ProductOut, SaleOut } from "@/api/types";
import { capQuantity } from "../../logic/stockCap.ts";

export type CartLine = { product: ProductOut; quantity: number };

export type SalePhase =
  | { kind: "cart" }
  | { kind: "cash"; received: string }
  | { kind: "codi"; intent: PaymentIntentOut; status: string }
  | { kind: "done"; sale: SaleOut }
  | { kind: "error"; message: string };

export type SaleFlowState = {
  cart: CartLine[];
  draftKey: string | null;
  phase: SalePhase;
  stallId: string | null;
};

export type SaleFlowAction =
  | { type: "selectStall"; stallId: string | null }
  | {
      type: "addItem";
      product: ProductOut;
      nextKey: string;
      /** Inventario fresco; omitir o `stale` para no limitar. */
      stock?: number | null;
      stale?: boolean;
    }
  | {
      type: "bump";
      productId: string;
      delta: number;
      nextKey: string;
      stock?: number | null;
      stale?: boolean;
    }
  | { type: "openCash"; received: string }
  | { type: "openCodi"; intent: PaymentIntentOut }
  | { type: "intentUpdated"; intent: PaymentIntentOut }
  | { type: "paid"; sale: SaleOut }
  /** Sale CoDi: vuelve a cart conservando productos (la venta en API queda pendiente). */
  | { type: "closeCodi" }
  /** Nuevo QR: regenera draftKey y sale de la hoja CoDi. */
  | { type: "renewDraftKey"; nextKey: string }
  | { type: "cancel" }
  | { type: "reset" }
  | { type: "setError"; message: string };

export const initialSaleFlowState: SaleFlowState = {
  cart: [],
  draftKey: null,
  phase: { kind: "cart" },
  stallId: null,
};

function upsertCart(cart: CartLine[], product: ProductOut, delta: number): CartLine[] {
  const found = cart.find((line) => line.product.id === product.id);
  if (!found) {
    if (delta <= 0) return cart;
    return [...cart, { product, quantity: delta }];
  }
  return cart
    .map((line) =>
      line.product.id === product.id ? { ...line, quantity: line.quantity + delta } : line,
    )
    .filter((line) => line.quantity > 0);
}

function bumpCart(cart: CartLine[], productId: string, delta: number): CartLine[] {
  return cart
    .map((line) =>
      line.product.id === productId ? { ...line, quantity: line.quantity + delta } : line,
    )
    .filter((line) => line.quantity > 0);
}

function cleared(
  phaseFallback: SalePhase = { kind: "cart" },
  stallId: string | null = null,
): SaleFlowState {
  return { cart: [], draftKey: null, phase: phaseFallback, stallId };
}

function cartFingerprint(cart: CartLine[]): string {
  return cart.map((line) => `${line.product.id}:${line.quantity}`).join("|");
}

/** Tras done/codi/error, un cambio de carrito vuelve a cobro limpio (sin intent). */
function phaseAfterCartEdit(phase: SalePhase): SalePhase {
  if (phase.kind === "done" || phase.kind === "codi" || phase.kind === "error") {
    return { kind: "cart" };
  }
  return phase;
}

export function saleFlowReducer(state: SaleFlowState, action: SaleFlowAction): SaleFlowState {
  switch (action.type) {
    case "selectStall":
      if (state.stallId === action.stallId) return state;
      return cleared({ kind: "cart" }, action.stallId);
    case "addItem": {
      const current = state.cart.find((line) => line.product.id === action.product.id)?.quantity ?? 0;
      const nextQty = capQuantity(current + 1, action.stock, Boolean(action.stale));
      if (nextQty <= current) return state;
      const cart = upsertCart(state.cart, action.product, nextQty - current);
      if (cartFingerprint(cart) === cartFingerprint(state.cart)) return state;
      // Nueva clave en cada cambio de carrito (vacío→lleno o cantidad/ítems).
      return {
        cart,
        draftKey: action.nextKey,
        phase: phaseAfterCartEdit(state.phase),
        stallId: state.stallId,
      };
    }
    case "bump": {
      const current = state.cart.find((line) => line.product.id === action.productId)?.quantity ?? 0;
      const desired = current + action.delta;
      const nextQty =
        action.delta > 0
          ? capQuantity(desired, action.stock, Boolean(action.stale))
          : Math.max(0, desired);
      if (nextQty === current) return state;
      const cart = bumpCart(state.cart, action.productId, nextQty - current);
      if (cart.length === 0) return cleared({ kind: "cart" }, state.stallId);
      if (cartFingerprint(cart) === cartFingerprint(state.cart)) return state;
      return {
        cart,
        draftKey: action.nextKey,
        phase: phaseAfterCartEdit(state.phase),
        stallId: state.stallId,
      };
    }
    case "openCash":
      return { ...state, phase: { kind: "cash", received: action.received } };
    case "openCodi":
      return {
        ...state,
        phase: { kind: "codi", intent: action.intent, status: action.intent.status },
      };
    case "intentUpdated":
      if (state.phase.kind !== "codi") return state;
      return {
        ...state,
        phase: { kind: "codi", intent: action.intent, status: action.intent.status },
      };
    case "paid":
      return cleared({ kind: "done", sale: action.sale }, state.stallId);
    case "closeCodi":
      if (state.phase.kind !== "codi") return state;
      return { ...state, phase: { kind: "cart" } };
    case "renewDraftKey":
      return { ...state, draftKey: action.nextKey, phase: { kind: "cart" } };
    case "cancel":
      return cleared({ kind: "cart" }, state.stallId);
    case "reset":
      return cleared({ kind: "cart" }, state.stallId);
    case "setError":
      return { ...state, phase: { kind: "error", message: action.message } };
    default:
      return state;
  }
}

export function cartTotalCents(cart: CartLine[]): number {
  return cart.reduce((sum, line) => sum + line.product.price_cents * line.quantity, 0);
}

export function cartCount(cart: CartLine[]): number {
  return cart.reduce((sum, line) => sum + line.quantity, 0);
}

/** true si la UI debe mostrar Cobrar / Cobrar con CoDi (sin intent viejo). */
export function showsChargeButtons(state: SaleFlowState): boolean {
  if (state.cart.length === 0) return false;
  return state.phase.kind === "cart" || state.phase.kind === "cash" || state.phase.kind === "error";
}
