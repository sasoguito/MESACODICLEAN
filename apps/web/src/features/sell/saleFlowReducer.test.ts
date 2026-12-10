import type { PaymentIntentOut, ProductOut, SaleOut } from "../../api/types.ts";
import {
  initialSaleFlowState,
  saleFlowReducer,
  showsChargeButtons,
  type SaleFlowState,
} from "./saleFlowReducer.ts";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

function product(id: string, name = "Papa", price = 4500): ProductOut {
  return {
    id,
    business_id: "b1",
    name,
    price_cents: price,
    category: "Comida",
    photo_url: null,
    is_available: true,
  };
}

function intent(status = "pending"): PaymentIntentOut {
  return {
    id: "i1",
    sale_id: "s1",
    status,
    amount_cents: 4500,
    qr_string: "codi://x",
    qr_image_base64: null,
  };
}

function sale(): SaleOut {
  return {
    id: "s1",
    stall_id: "st1",
    day_session_id: "d1",
    folio: "V-000001",
    status: "paid",
    payment_method: "codi",
    total_cents: 4500,
    amount_received_cents: 4500,
    change_cents: 0,
    created_at: "2026-12-10T00:00:00Z",
    items: [],
  };
}

function run(actions: Parameters<typeof saleFlowReducer>[1][], start: SaleFlowState = initialSaleFlowState) {
  return actions.reduce(saleFlowReducer, start);
}

const papa = product("p1");

let state = run([
  { type: "addItem", product: papa, nextKey: "key-1" },
  { type: "openCodi", intent: intent("pending") },
  { type: "paid", sale: sale() },
]);
assert(state.phase.kind === "done", "tras pagar queda done");
assert(state.cart.length === 0, "done limpia carrito");
assert(state.draftKey === null, "done limpia draftKey");
assert(showsChargeButtons(state) === false, "done no muestra cobro");

state = saleFlowReducer(state, { type: "addItem", product: papa, nextKey: "key-2" });
assert(state.phase.kind === "cart", "agregar tras CoDi vuelve a cart");
assert(state.cart.length === 1, "hay un producto");
assert(state.draftKey === "key-2", "nueva draftKey");
assert(showsChargeButtons(state) === true, "vuelven Cobrar y Cobrar con CoDi");
assert(!("intent" in state.phase), "sin intent previo");

state = run([
  { type: "addItem", product: papa, nextKey: "k" },
  { type: "openCodi", intent: intent() },
  { type: "addItem", product: product("p2", "Plátano"), nextKey: "k2" },
]);
assert(state.phase.kind === "cart", "agregar en medio de CoDi limpia intent");
assert(showsChargeButtons(state) === true, "botones de cobro visibles");

state = run([
  { type: "addItem", product: papa, nextKey: "k" },
  { type: "openCash", received: "100" },
  { type: "cancel" },
]);
assert(state.cart.length === 0 && state.draftKey === null && state.phase.kind === "cart", "cancel limpia todo");

console.log("ok");
