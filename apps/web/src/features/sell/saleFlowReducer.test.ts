import assert from "node:assert/strict";
import test from "node:test";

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

test("addItem no pasa del inventario fresco", () => {
  let state = saleFlowReducer(initialSaleFlowState, {
    type: "addItem",
    product: papa,
    nextKey: "k1",
    stock: 2,
    stale: false,
  });
  state = saleFlowReducer(state, {
    type: "addItem",
    product: papa,
    nextKey: "k2",
    stock: 2,
    stale: false,
  });
  state = saleFlowReducer(state, {
    type: "addItem",
    product: papa,
    nextKey: "k3",
    stock: 2,
    stale: false,
  });
  assert.equal(state.cart[0]?.quantity, 2);
  // stale permite superar
  state = saleFlowReducer(state, {
    type: "addItem",
    product: papa,
    nextKey: "k4",
    stock: 2,
    stale: true,
  });
  assert.equal(state.cart[0]?.quantity, 3);
});

test("tras CoDi pagado, agregar producto vuelve Cobrar sin intent", () => {
  let state = run([
    { type: "addItem", product: papa, nextKey: "key-1" },
    { type: "openCodi", intent: intent("pending") },
    { type: "paid", sale: sale() },
  ]);
  assert.equal(state.phase.kind, "done");
  assert.equal(state.cart.length, 0);
  assert.equal(state.draftKey, null);

  state = saleFlowReducer(state, { type: "addItem", product: papa, nextKey: "key-2" });
  assert.equal(state.phase.kind, "cart");
  assert.equal(showsChargeButtons(state), true);
  assert.equal("intent" in state.phase, false);
});

test("draftKey estable entre cobros; regenera al cambiar el carrito", () => {
  let state = saleFlowReducer(initialSaleFlowState, { type: "addItem", product: papa, nextKey: "draft-a" });
  const first = state.draftKey;
  assert.equal(first, "draft-a");
  assert.equal(state.draftKey, first);
  assert.equal(codiIdempotencyKey(first!), "draft-a-codi");

  state = saleFlowReducer(state, { type: "bump", productId: "p1", delta: 1, nextKey: "draft-b" });
  assert.equal(state.draftKey, "draft-b");
  assert.notEqual(state.draftKey, first);

  state = saleFlowReducer(state, { type: "addItem", product: product("p2", "Plátano"), nextKey: "draft-c" });
  assert.equal(state.draftKey, "draft-c");
});

test("closeCodi conserva carrito; renewDraftKey regenera clave", () => {
  let state = run([
    { type: "addItem", product: papa, nextKey: "codi-1" },
    { type: "openCodi", intent: intent("pending") },
    { type: "closeCodi" },
  ]);
  assert.equal(state.phase.kind, "cart");
  assert.equal(state.cart.length, 1);
  assert.equal(state.draftKey, "codi-1");
  assert.equal(showsChargeButtons(state), true);

  state = saleFlowReducer(state, { type: "renewDraftKey", nextKey: "codi-2" });
  assert.equal(state.draftKey, "codi-2");
  assert.equal(state.cart.length, 1);
});

test("cancel limpia carrito y draftKey", () => {
  const state = run([
    { type: "addItem", product: papa, nextKey: "k" },
    { type: "openCash", received: "100" },
    { type: "cancel" },
  ]);
  assert.equal(state.cart.length, 0);
  assert.equal(state.draftKey, null);
  assert.equal(state.phase.kind, "cart");
});

test("cambiar puesto limpia el carrito, cantidades y clave del puesto anterior", () => {
  let state = saleFlowReducer(initialSaleFlowState, {
    type: "selectStall",
    stallId: "puesto-1",
  });
  state = saleFlowReducer(state, {
    type: "addItem",
    product: papa,
    nextKey: "draft-puesto-1",
  });
  state = saleFlowReducer(state, {
    type: "bump",
    productId: papa.id,
    delta: 2,
    nextKey: "draft-puesto-1-updated",
  });

  state = saleFlowReducer(state, { type: "selectStall", stallId: "puesto-2" });
  assert.equal(state.stallId, "puesto-2");
  assert.deepEqual(state.cart, []);
  assert.equal(state.draftKey, null);
  assert.equal(state.phase.kind, "cart");
});

test("createSaleOnce reintenta solo GET y cachea el POST", async () => {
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
      assert.equal(id, "sale-99");
      return sale(id);
    },
  });
  assert.equal(confirmed.id, "sale-99");
  assert.equal(posts, 1);
  assert.equal(gets, 3);
  assert.equal(peekSalePostId("draft-a"), "sale-99");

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
  assert.equal(posts, 0);
  assert.equal(gets, 1);
  assert.equal(again.id, "sale-99");
  clearSalePostCache();
});

test("codiStatus: desconocidos como pending; countdown", () => {
  assert.equal(normalizeCodiStatus("weird"), "pending");
  assert.equal(normalizeCodiStatus("paid"), "paid");
  assert.equal(isIntentPaid({ status: "pending", paid_at: "2026-01-01T00:00:00Z", sale_status: null }), true);
  assert.equal(
    isIntentExpired({ status: "pending", expires_at: "2020-01-01T00:00:00Z" }, Date.parse("2026-01-01T00:00:00Z")),
    true,
  );
  assert.equal(formatCountdown(65_000), "01:05");
  assert.equal(formatCountdown(-1000), "00:00");
});

test("codiStatus: mismatch y por_conciliar → needs_reconcile, no paid", () => {
  assert.equal(normalizeCodiStatus("mismatch"), "needs_reconcile");
  assert.equal(normalizeCodiStatus("por_conciliar"), "needs_reconcile");
  assert.equal(
    isIntentPaid({ status: "mismatch", paid_at: "2026-01-01T00:00:00Z", sale_status: "por_conciliar" }),
    false,
  );
  assert.equal(
    isIntentPaid({ status: "awaiting", paid_at: null, sale_status: "por_conciliar" }),
    false,
  );
});
