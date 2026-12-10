import type { SaleCreateRequest, SaleOut } from "@/api/types";

/** Evita un segundo POST si el GET de confirmación falló tras un alta exitosa. */
const postedByKey = new Map<string, string>();

export function clearSalePostCache() {
  postedByKey.clear();
}

export function peekSalePostId(idempotencyKey: string): string | undefined {
  return postedByKey.get(idempotencyKey);
}

export type SaleWriteDeps = {
  post: (body: SaleCreateRequest) => Promise<SaleOut>;
  get: (id: string) => Promise<SaleOut>;
  retries?: number;
};

function isTransientGetError(error: unknown): boolean {
  if (!error || typeof error !== "object") return true;
  const status = "status" in error ? Number(error.status) : NaN;
  const code = "code" in error ? String(error.code) : "";
  if (status === 0) return true;
  if (code === "RED" || code === "TIMEOUT") return true;
  if (status >= 500) return true;
  return false;
}

/**
 * POST una sola vez por `idempotency_key` (en esta sesión).
 * Si el GET falla de forma transitoria, reintenta solo el GET.
 */
export async function createSaleOnce(body: SaleCreateRequest, deps: SaleWriteDeps): Promise<SaleOut> {
  const key = body.idempotency_key;
  let id = postedByKey.get(key);
  if (!id) {
    const created = await deps.post(body);
    id = created.id;
    postedByKey.set(key, id);
  }

  const retries = deps.retries ?? 3;
  let lastError: unknown;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      return await deps.get(id);
    } catch (error) {
      lastError = error;
      if (!isTransientGetError(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("No se pudo confirmar la venta.");
}

export function cashIdempotencyKey(draftKey: string): string {
  return draftKey;
}

export function codiIdempotencyKey(draftKey: string): string {
  return `${draftKey}-codi`;
}
