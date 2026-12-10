import type { SaleCreateRequest, SaleSyncResult } from "../../api/types.ts";
import {
  OFFLINE_QUEUE_CAP,
  OFFLINE_SYNC_BATCH,
  applySyncBatch,
  canEnqueueOffline,
  chunkPending,
  discardFailed,
  emptyOfflineQueue,
  enqueuePending,
  retryFailedSale,
  storageKeyForBusiness,
} from "./offlineQueue.ts";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

function sale(key: string): SaleCreateRequest {
  return {
    stall_id: "st1",
    day_session_id: "d1",
    items: [{ product_id: "p1", quantity: 1 }],
    amount_received_cents: 1000,
    idempotency_key: key,
    offline: true,
  };
}

assert(storageKeyForBusiness("biz-1") === "mesa.offline.sales.biz-1", "clave por business");

assert(canEnqueueOffline(0).ok === true, "cupo libre");
assert(canEnqueueOffline(OFFLINE_QUEUE_CAP - 1).ok === true, "casi al tope");
const full = canEnqueueOffline(OFFLINE_QUEUE_CAP);
assert(full.ok === false, "tope 200 bloquea");
if (!full.ok) assert(full.message.includes("200"), "mensaje claro de tope");

const many = Array.from({ length: 120 }, (_, i) => sale(`k-${i}`));
const batches = chunkPending(many);
assert(batches.length === 3, "120 ventas → 3 lotes");
assert(batches[0]!.length === OFFLINE_SYNC_BATCH, "primer lote 50");
assert(batches[1]!.length === 50, "segundo lote 50");
assert(batches[2]!.length === 20, "tercer lote 20");

const pending = [sale("a"), sale("b"), sale("c"), sale("d")];
const batch = [sale("a"), sale("b"), sale("c")];
const results: SaleSyncResult[] = [
  { idempotency_key: "a", status: "created", sale: null, detail: null },
  { idempotency_key: "b", status: "duplicate", sale: null, detail: null },
  { idempotency_key: "c", status: "error", sale: null, detail: "CLABE inválida" },
];
const after = applySyncBatch(pending, batch, results, "2026-12-10T12:00:00Z");
assert(after.pending.map((s) => s.idempotency_key).join(",") === "d", "created/duplicate salen; d queda");
assert(after.failed.length === 1, "error a failed");
assert(after.failed[0]!.detail === "CLABE inválida", "detail del servidor");
assert(after.failed[0]!.failed_at === "2026-12-10T12:00:00Z", "momento del fallo");

let snap = emptyOfflineQueue();
for (let i = 0; i < OFFLINE_QUEUE_CAP; i += 1) {
  const next = enqueuePending(snap, sale(`fill-${i}`));
  assert(next.ok, `enqueue ${i}`);
  if (next.ok) snap = next.snapshot;
}
const blocked = enqueuePending(snap, sale("overflow"));
assert(blocked.ok === false, "enqueue respeta tope");

snap = {
  pending: [sale("p1")],
  failed: [{ sale: sale("f1"), detail: "boom", failed_at: "t" }],
};
const retried = retryFailedSale(snap, "f1");
assert(retried.ok === true, "retry ok");
if (retried.ok) {
  assert(retried.snapshot.pending.some((s) => s.idempotency_key === "f1"), "vuelve a pending");
  assert(retried.snapshot.failed.length === 0, "sale de failed");
}

const discarded = discardFailed(snap.failed, "f1");
assert(discarded.length === 0, "discard quita failed");

console.log("ok");
