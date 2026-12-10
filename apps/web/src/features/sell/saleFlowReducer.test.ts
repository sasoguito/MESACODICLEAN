import { clearSalePostCache, codiIdempotencyKey, createSaleOnce, peekSalePostId } from "../../api/saleWrite.ts";
import type { PaymentIntentOut, ProductOut, SaleCreateRequest, SaleOut } from "../../api/types.ts";
import {
  formatCountdown,
  isIntentExpired,
  isIntentPaid,
  normalizeCodiStatus,
} from "./codiStatus.ts";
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

function sale(id = "s1"): SaleOut {
  return {
    id,
    stall_id: "st1",
    day_session_id: "d1",
    folio: "V-000001",
    status: "paid",
    payment_method: "cash",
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

// --- T2: CoDi then add item ---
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
assert(showsChargeButtons(state) === true, "vuelven Cobrar y Cobrar con CoDi");
assert(!("intent" in state.phase), "sin intent previo");

// --- T3: draftKey estable entre intentos de cobro ---
state = saleFlowReducer(initialSaleFlowState, { type: "addItem", product: papa, nextKey: "draft-a" });
const firstChargeKey = state.draftKey;
const secondChargeKey = state.draftKey;
assert(firstChargeKey === "draft-a", "clave al llenar carrito");
assert(firstChargeKey === secondChargeKey, "dos cobros seguidos sin cambiar carrito usan la misma clave");
assert(codiIdempotencyKey(firstChargeKey!) === "draft-a-codi", "CoDi usa draftKey-codi");

state = saleFlowReducer(state, { type: "bump", productId: "p1", delta: 1, nextKey: "draft-b" });
assert(state.draftKey === "draft-b", "tras modificar el carrito hay otra clave");
assert(state.draftKey !== firstChargeKey, "la clave cambió al bumpear");

state = saleFlowReducer(state, { type: "addItem", product: product("p2", "Plátano"), nextKey: "draft-c" });
assert(state.draftKey === "draft-c", "agregar otro producto regenera clave");

state = run([
  { type: "addItem", product: papa, nextKey: "k" },
  { type: "openCash", received: "100" },
  { type: "cancel" },
]);
assert(state.cart.length === 0 && state.draftKey === null && state.phase.kind === "cart", "cancel limpia todo");

// --- T3: createSaleOnce reintenta solo GET ---
clearSalePostCache();
const body: SaleCreateRequest = {
  stall_id: "st1",
  day_session_id: "d1",
  items: [{ product_id: "p1", quantity: 1 }],
  amount_received_cents: 4500,
  idempotency_key: "draft-a",
};
let posts = 0;
let gets = 0;
const confirmed = await createSaleOnce(body, {
  retries: 3,
  post: async () => {
    posts += 1;
    return sale("sale-99");
  },
  get: async (id) => {
    gets += 1;
    if (gets < 3) {
      const err = new Error("red");
      Object.assign(err, { status: 0, code: "RED" });
      throw err;
    }
    assert(id === "sale-99", "GET usa id del POST");
    return sale(id);
  },
});
assert(confirmed.id === "sale-99", "venta confirmada");
assert(posts === 1, "un solo POST");
assert(gets === 3, "GET reintentado");
assert(peekSalePostId("draft-a") === "sale-99", "cachea el id del POST");

posts = 0;
gets = 0;
const again = await createSaleOnce(body, {
  post: async () => {
    posts += 1;
    return sale("sale-should-not");
  },
  get: async (id) => {
    gets += 1;
    return sale(id);
  },
});
assert(posts === 0, "segundo cobro con misma clave no hace POST");
assert(gets === 1, "segundo cobro solo GET");
assert(again.id === "sale-99", "reutiliza la venta");

clearSalePostCache();

// --- T4: closeCodi conserva carrito; renewDraftKey regenera clave ---
state = run([
  { type: "addItem", product: papa, nextKey: "codi-1" },
  { type: "openCodi", intent: intent("pending") },
  { type: "closeCodi" },
]);
assert(state.phase.kind === "cart", "Cancelar CoDi vuelve a cart");
assert(state.cart.length === 1, "Cancelar CoDi conserva productos");
assert(state.draftKey === "codi-1", "Cancelar CoDi conserva draftKey");
assert(showsChargeButtons(state) === true, "tras cancelar CoDi se puede cobrar de nuevo");

const beforeRenew = state.draftKey;
state = saleFlowReducer(state, { type: "renewDraftKey", nextKey: "codi-2" });
assert(state.draftKey === "codi-2" && state.draftKey !== beforeRenew, "Generar nuevo QR usa otra draftKey");
assert(state.cart.length === 1, "renew conserva carrito");

assert(normalizeCodiStatus("pending") === "pending", "pending");
assert(normalizeCodiStatus("paid") === "paid", "paid");
assert(normalizeCodiStatus("expired") === "expired", "expired");
assert(normalizeCodiStatus("weird-backend-value") === "pending", "desconocido como pending");
assert(isIntentPaid({ status: "pending", paid_at: "2026-01-01T00:00:00Z", sale_status: null }), "paid_at cuenta");
assert(isIntentExpired({ status: "pending", expires_at: "2020-01-01T00:00:00Z" }, Date.parse("2026-01-01T00:00:00Z")), "expires_at");
assert(formatCountdown(65_000) === "01:05", "countdown mm:ss");
assert(formatCountdown(-1000) === "00:00", "countdown no negativo");

console.log("ok");
