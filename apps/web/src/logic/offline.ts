/** Compat: la cola vive en `features/sell/offlineQueue` + `offlineStore` + `offlineSync`. */
export {
  OFFLINE_QUEUE_CAP,
  OFFLINE_SYNC_BATCH,
  canEnqueueOffline,
  emptyOfflineQueue,
  queueTotals,
  storageKeyForBusiness,
  type FailedOfflineSale,
  type OfflineQueueSnapshot,
} from "@/features/sell/offlineQueue";

export { loadOfflineQueue, saveOfflineQueue } from "@/features/sell/offlineStore";

export {
  enqueueOfflineSaleForBusiness,
  refreshOfflineQueue,
  syncOfflineQueue,
} from "@/features/sell/offlineSync";
