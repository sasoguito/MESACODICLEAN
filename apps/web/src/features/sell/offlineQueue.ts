import type { SaleCreateRequest, SaleSyncResult } from "@/api/types";

export const OFFLINE_QUEUE_CAP = 200;
export const OFFLINE_SYNC_BATCH = 50;

export type FailedOfflineSale = {
  sale: SaleCreateRequest;
  detail: string;
  failed_at: string;
};

export type OfflineQueueSnapshot = {
  pending: SaleCreateRequest[];
  failed: FailedOfflineSale[];
};

export const emptyOfflineQueue = (): OfflineQueueSnapshot => ({ pending: [], failed: [] });

export function storageKeyForBusiness(businessId: string): string {
  return `mesa.offline.sales.${businessId}`;
}

export function canEnqueueOffline(pendingCount: number): { ok: true } | { ok: false; message: string } {
  if (pendingCount >= OFFLINE_QUEUE_CAP) {
    return {
      ok: false,
      message: `Cola llena (${OFFLINE_QUEUE_CAP}). Sincroniza o descarta pendientes antes de vender sin red.`,
    };
  }
  return { ok: true };
}

/** Divide la cola en lotes de a lo más `batchSize` (API `/sales/sync` = 50). */
export function chunkPending(
  pending: SaleCreateRequest[],
  batchSize: number = OFFLINE_SYNC_BATCH,
): SaleCreateRequest[][] {
  if (batchSize <= 0) return [];
  const chunks: SaleCreateRequest[][] = [];
  for (let i = 0; i < pending.length; i += batchSize) {
    chunks.push(pending.slice(i, i + batchSize));
  }
  return chunks;
}

/**
 * Aplica un lote de resultados del sync.
 * `created` / `duplicate` salen de pending; `error` pasa a failed con detail + momento.
 */
export function applySyncBatch(
  pending: SaleCreateRequest[],
  batch: SaleCreateRequest[],
  results: SaleSyncResult[],
  nowIso: string,
  previousFailed: FailedOfflineSale[] = [],
): OfflineQueueSnapshot {
  const byKey = new Map(results.map((result) => [result.idempotency_key, result]));
  const stillPending: SaleCreateRequest[] = [];
  const newFailed: FailedOfflineSale[] = [];

  for (const sale of batch) {
    const result = byKey.get(sale.idempotency_key);
    if (!result) {
      stillPending.push(sale);
      continue;
    }
    if (result.status === "created" || result.status === "duplicate") {
      continue;
    }
    if (result.status === "error") {
      newFailed.push({
        sale,
        detail: result.detail?.trim() || "Error al sincronizar la venta.",
        failed_at: nowIso,
      });
      continue;
    }
    stillPending.push(sale);
  }

  const batchKeys = new Set(batch.map((sale) => sale.idempotency_key));
  const untouched = pending.filter((sale) => !batchKeys.has(sale.idempotency_key));
  const failedKeys = new Set(newFailed.map((item) => item.sale.idempotency_key));
  const keptFailed = previousFailed.filter((item) => !failedKeys.has(item.sale.idempotency_key));

  return {
    pending: [...untouched, ...stillPending],
    failed: [...keptFailed, ...newFailed],
  };
}

export function discardFailed(
  failed: FailedOfflineSale[],
  idempotencyKey: string,
): FailedOfflineSale[] {
  return failed.filter((item) => item.sale.idempotency_key !== idempotencyKey);
}

export function retryFailedSale(
  snapshot: OfflineQueueSnapshot,
  idempotencyKey: string,
): { ok: true; snapshot: OfflineQueueSnapshot } | { ok: false; message: string } {
  const item = snapshot.failed.find((row) => row.sale.idempotency_key === idempotencyKey);
  if (!item) return { ok: false, message: "Esa venta ya no está en fallidos." };
  const gate = canEnqueueOffline(snapshot.pending.length);
  if (!gate.ok) return gate;
  return {
    ok: true,
    snapshot: {
      pending: [...snapshot.pending, item.sale],
      failed: discardFailed(snapshot.failed, idempotencyKey),
    },
  };
}

export function enqueuePending(
  snapshot: OfflineQueueSnapshot,
  sale: SaleCreateRequest,
): { ok: true; snapshot: OfflineQueueSnapshot } | { ok: false; message: string } {
  const gate = canEnqueueOffline(snapshot.pending.length);
  if (!gate.ok) return gate;
  return {
    ok: true,
    snapshot: { ...snapshot, pending: [...snapshot.pending, { ...sale, offline: true }] },
  };
}

export function queueTotals(snapshot: OfflineQueueSnapshot): {
  pending: number;
  failed: number;
  total: number;
} {
  return {
    pending: snapshot.pending.length,
    failed: snapshot.failed.length,
    total: snapshot.pending.length + snapshot.failed.length,
  };
}
