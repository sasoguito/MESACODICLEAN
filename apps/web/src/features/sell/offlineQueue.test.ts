import assert from "node:assert/strict";
import test from "node:test";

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

test("clave de almacenamiento por business_id", () => {
  assert.equal(storageKeyForBusiness("biz-1"), "mesa.offline.sales.biz-1");
});

test("tope 200 bloquea con mensaje claro", () => {
  assert.equal(canEnqueueOffline(0).ok, true);
  assert.equal(canEnqueueOffline(OFFLINE_QUEUE_CAP - 1).ok, true);
  const full = canEnqueueOffline(OFFLINE_QUEUE_CAP);
  assert.equal(full.ok, false);
  if (!full.ok) assert.match(full.message, /200/);
});

test("lotes de 50", () => {
  const many = Array.from({ length: 120 }, (_, i) => sale(`k-${i}`));
  const batches = chunkPending(many);
  assert.equal(batches.length, 3);
  assert.equal(batches[0]!.length, OFFLINE_SYNC_BATCH);
  assert.equal(batches[1]!.length, 50);
  assert.equal(batches[2]!.length, 20);
});

test("created/duplicate salen; error pasa a failed", () => {
  const pending = [sale("a"), sale("b"), sale("c"), sale("d")];
  const batch = [sale("a"), sale("b"), sale("c")];
  const results: SaleSyncResult[] = [
    { idempotency_key: "a", status: "created", sale: null, detail: null },
    { idempotency_key: "b", status: "duplicate", sale: null, detail: null },
    { idempotency_key: "c", status: "error", sale: null, detail: "CLABE inválida" },
  ];
  const after = applySyncBatch(pending, batch, results, "2026-12-10T12:00:00Z");
  assert.equal(after.pending.map((s) => s.idempotency_key).join(","), "d");
  assert.equal(after.failed.length, 1);
  assert.equal(after.failed[0]!.detail, "CLABE inválida");
  assert.equal(after.failed[0]!.failed_at, "2026-12-10T12:00:00Z");
});

test("enqueue respeta tope; retry y discard de failed", () => {
  let snap = emptyOfflineQueue();
  for (let i = 0; i < OFFLINE_QUEUE_CAP; i += 1) {
    const next = enqueuePending(snap, sale(`fill-${i}`));
    assert.equal(next.ok, true);
    if (next.ok) snap = next.snapshot;
  }
  assert.equal(enqueuePending(snap, sale("overflow")).ok, false);

  snap = {
    pending: [sale("p1")],
    failed: [{ sale: sale("f1"), detail: "boom", failed_at: "t" }],
  };
  const retried = retryFailedSale(snap, "f1");
  assert.equal(retried.ok, true);
  if (retried.ok) {
    assert.ok(retried.snapshot.pending.some((s) => s.idempotency_key === "f1"));
    assert.equal(retried.snapshot.failed.length, 0);
  }
  assert.equal(discardFailed(snap.failed, "f1").length, 0);
});
