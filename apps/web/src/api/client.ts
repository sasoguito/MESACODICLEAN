import type {
  AttendanceListResponse,
  AttendanceOut,
  AuthResponse,
  BusinessOut,
  CashCutOut,
  CashCutPreviewOut,
  CodiIntentResponse,
  CoverageOut,
  CreditOut,
  DaySessionOut,
  EmployeeOut,
  ExpenseOut,
  InventoryMovementOut,
  InventoryResult,
  MeResponse,
  NotificationListResponse,
  PaymentIntentOut,
  PeyIntegrationOut,
  PeyOnboardingStatus,
  ProductOut,
  ReportSummaryOut,
  SaleCreateRequest,
  SaleOut,
  SaleSyncResponse,
  StallOut,
  StockLevelOut,
  WhatsAppStatusOut,
} from "@/api/types";
import { messageFromDetail } from "@/api/errorCopy";
import { clampSalesLimit, SALES_LIMIT_MAX } from "@/logic/salesLimits";
import {
  GET_RETRY_DELAY_MS,
  WARMUP_BANNER_AFTER_MS,
  isAbortError,
  isAuthPath,
  isIdempotentGet,
  isRetriableTransportError,
  timeoutMsFor,
} from "@/api/networkPolicy";
import { createSaleOnce } from "@/api/saleWrite";

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://mesa-api-z7ww.onrender.com";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export { translateApiDetail } from "@/api/errorCopy";

let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshPromise: Promise<"ok" | "unauthorized" | "transient"> | null = null;
let authFailureHandler: (() => void) | null = null;
let apiSuccessListener: (() => void) | null = null;
/** Mientras sea true, la primera llamada a `/auth/*` usa timeout de 60 s. */
let authFirstCallPending = true;
let wakingServer = false;
const wakingListeners = new Set<(waking: boolean) => void>();

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function setWakingServer(next: boolean) {
  if (wakingServer === next) return;
  wakingServer = next;
  wakingListeners.forEach((listener) => listener(next));
}

export function subscribeServerWake(listener: (waking: boolean) => void): () => void {
  wakingListeners.add(listener);
  listener(wakingServer);
  return () => {
    wakingListeners.delete(listener);
  };
}

export function isServerWaking(): boolean {
  return wakingServer;
}

/** Tras un GET/POST exitoso (p. ej. para vaciar la cola offline). No se dispara en /sales/sync. */
export function setApiSuccessListener(listener: (() => void) | null) {
  apiSuccessListener = listener;
}

function notifyApiSuccess(path: string) {
  if (!apiSuccessListener) return;
  if (path.includes("/sales/sync") || path.includes("/healthz")) return;
  queueMicrotask(() => {
    try {
      apiSuccessListener?.();
    } catch {
      // listeners no deben tumbar el request
    }
  });
}

export function setTokens(access: string | null, refresh: string | null) {
  accessToken = access;
  refreshToken = refresh;
}

export function getRefreshToken() {
  return refreshToken;
}

/** Si el refresh confirma 401, la sesión local debe cerrarse. */
export function setAuthFailureHandler(handler: (() => void) | null) {
  authFailureHandler = handler;
}

async function rawOnce<T>(path: string, method: string, body?: unknown, auth = true): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const useAuthBudget = authFirstCallPending && isAuthPath(path);
  const timeoutMs = timeoutMsFor(path, authFirstCallPending);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (isAbortError(error) || controller.signal.aborted) {
      throw new ApiError(0, "TIMEOUT", "La petición tardó demasiado. Intenta de nuevo.");
    }
    throw new ApiError(0, "RED", "Sin conexión con MESA.");
  } finally {
    clearTimeout(timer);
    if (useAuthBudget) authFirstCallPending = false;
  }

  if (response.status === 204) {
    notifyApiSuccess(path);
    return undefined as T;
  }
  const payload = (await response.json().catch(() => null)) as { detail?: unknown } | null;
  if (!response.ok) {
    const parsed = messageFromDetail(payload?.detail, response.status);
    throw new ApiError(response.status, parsed.code, parsed.message);
  }
  notifyApiSuccess(path);
  return payload as T;
}

async function raw<T>(path: string, method: string, body?: unknown, auth = true): Promise<T> {
  try {
    return await rawOnce<T>(path, method, body, auth);
  } catch (error) {
    // Un solo reintento automático: solo GET idempotentes; nunca POST/PUT/PATCH/DELETE.
    if (
      isIdempotentGet(method) &&
      error instanceof ApiError &&
      isRetriableTransportError(error)
    ) {
      await sleep(GET_RETRY_DELAY_MS);
      return rawOnce<T>(path, method, body, auth);
    }
    throw error;
  }
}

/**
 * Despierta el servidor (Render free) sin bloquear la UI.
 * Si `/healthz` tarda más de 4 s, notifica a `subscribeServerWake` para mostrar el banner.
 */
export async function warmUp(): Promise<void> {
  let bannerVisible = false;
  const bannerTimer = setTimeout(() => {
    bannerVisible = true;
    setWakingServer(true);
  }, WARMUP_BANNER_AFTER_MS);
  try {
    await rawOnce<{ status?: string } | Record<string, string>>("/healthz", "GET", undefined, false);
  } catch {
    // El arranque no debe fallar por el warm-up; las pantallas harán sus propios requests.
  } finally {
    clearTimeout(bannerTimer);
    if (bannerVisible) setWakingServer(false);
  }
}

async function refreshSession(): Promise<"ok" | "unauthorized" | "transient"> {
  if (!refreshToken) return "unauthorized";
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const pair = await raw<{ access_token: string; refresh_token: string }>(
          "/api/v1/auth/refresh",
          "POST",
          { refresh_token: refreshToken },
          false,
        );
        accessToken = pair.access_token;
        refreshToken = pair.refresh_token;
        return "ok";
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          accessToken = null;
          refreshToken = null;
          return "unauthorized";
        }
        return "transient";
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function api<T>(path: string, method = "GET", body?: unknown, auth = true): Promise<T> {
  try {
    return await raw<T>(path, method, body, auth);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && auth) {
      const result = await refreshSession();
      if (result === "ok") return raw<T>(path, method, body, auth);
      if (result === "unauthorized") {
        authFailureHandler?.();
        throw error;
      }
      throw new ApiError(0, "RED", "Sin conexión con MESA.");
    }
    throw error;
  }
}

export { GET_RETRY_DELAY_MS, DEFAULT_TIMEOUT_MS, AUTH_FIRST_TIMEOUT_MS } from "@/api/networkPolicy";

async function postThenGet<T extends { id: string }>(path: string, body: unknown): Promise<T> {
  const created = await api<T>(path, "POST", body);
  return api<T>(`${path}/${created.id}`);
}

export const mesa = {
  healthz() {
    return api<Record<string, string>>("/healthz", "GET", undefined, false);
  },
  register(body: unknown) {
    return api<AuthResponse>("/api/v1/auth/register-owner", "POST", body, false);
  },
  login(body: { email: string; password: string }) {
    return api<AuthResponse>("/api/v1/auth/login", "POST", body, false);
  },
  employeeLogin(code: string) {
    return api<AuthResponse>("/api/v1/auth/employee/login", "POST", { code }, false);
  },
  logout() {
    return api<void>("/api/v1/auth/logout", "POST", { refresh_token: refreshToken });
  },
  me() {
    return api<MeResponse>("/api/v1/auth/me");
  },
  updateMe(body: { email?: string; current_password: string }) {
    return api<MeResponse>("/api/v1/auth/me", "PATCH", body);
  },
  changePassword(body: { current_password: string; new_password: string }) {
    return api<void>("/api/v1/auth/change-password", "POST", body);
  },
  updateBusiness(body: unknown) {
    return api<BusinessOut>("/api/v1/businesses/me", "PATCH", body).then(async (updated) => {
      const read = await api<BusinessOut>("/api/v1/businesses/me");
      return read.id === updated.id ? read : updated;
    });
  },
  onboarding() {
    return api<PeyOnboardingStatus>("/api/v1/businesses/me/onboarding-status");
  },
  seedDemo() {
    return api<unknown>("/api/v1/businesses/me/seed-demo", "POST");
  },
  cleanupCatalog() {
    return api<{ archived_products: number }>("/api/v1/businesses/me/cleanup-catalog", "POST");
  },
  whatsapp() {
    return api<WhatsAppStatusOut>("/api/v1/businesses/me/whatsapp");
  },
  connectWhatsapp(body: { whatsapp_number: string; whatsapp_api_token: string }) {
    return api<WhatsAppStatusOut>("/api/v1/businesses/me/whatsapp", "PUT", body).then(() =>
      api<WhatsAppStatusOut>("/api/v1/businesses/me/whatsapp"),
    );
  },
  testWhatsapp() {
    return api<Record<string, string>>("/api/v1/businesses/me/whatsapp/test", "POST");
  },
  stalls() {
    return api<StallOut[]>("/api/v1/stalls");
  },
  createStall(body: { name: string; address?: string | null }) {
    return postThenGet<StallOut>("/api/v1/stalls", body);
  },
  updateStall(id: string, body: { name?: string | null; address?: string | null; is_active?: boolean | null }) {
    return api<StallOut>(`/api/v1/stalls/${id}`, "PATCH", body).then(() =>
      api<StallOut>(`/api/v1/stalls/${id}`),
    );
  },
  products() {
    return api<ProductOut[]>("/api/v1/products");
  },
  createProduct(body: unknown) {
    return postThenGet<ProductOut>("/api/v1/products", body);
  },
  updateProduct(id: string, body: unknown) {
    return api<ProductOut>(`/api/v1/products/${id}`, "PATCH", body).then(() =>
      api<ProductOut>(`/api/v1/products/${id}`),
    );
  },
  markSoldOut(id: string) {
    return api<ProductOut>(`/api/v1/products/${id}/sold-out`, "POST").then(() =>
      api<ProductOut>(`/api/v1/products/${id}`),
    );
  },
  markAvailable(id: string) {
    return api<ProductOut>(`/api/v1/products/${id}/available`, "POST").then(() =>
      api<ProductOut>(`/api/v1/products/${id}`),
    );
  },
  /** Baja de producto (DELETE → 204, operationId deactivate_product). */
  deleteProduct(id: string) {
    return api<void>(`/api/v1/products/${id}`, "DELETE");
  },
  stock(stallId?: string) {
    const query = stallId ? `?stall_id=${stallId}` : "";
    return api<StockLevelOut[]>(`/api/v1/stock${query}`);
  },
  inventoryEntry(body: unknown) {
    return api<InventoryResult>("/api/v1/inventory/entries", "POST", body).then(async (created) => {
      const stock = await api<StockLevelOut[]>(
        `/api/v1/stock?stall_id=${created.stock.stall_id}&product_id=${created.stock.product_id}`,
      );
      const read = stock.find((item) => item.id === created.stock.id);
      return { ...created, stock: read ?? created.stock };
    });
  },
  waste(body: unknown) {
    return api<InventoryResult>("/api/v1/inventory/waste", "POST", body).then(async (created) => {
      const stock = await api<StockLevelOut[]>(
        `/api/v1/stock?stall_id=${created.stock.stall_id}&product_id=${created.stock.product_id}`,
      );
      const read = stock.find((item) => item.id === created.stock.id);
      return { ...created, stock: read ?? created.stock };
    });
  },
  inventoryMovements(params?: { stall_id?: string; limit?: number }) {
    const search = new URLSearchParams();
    if (params?.stall_id) search.set("stall_id", params.stall_id);
    if (params?.limit != null) search.set("limit", String(params.limit));
    const query = search.toString();
    return api<InventoryMovementOut[]>(
      `/api/v1/inventory/movements${query ? `?${query}` : ""}`,
    );
  },
  sessions(stallId?: string) {
    const query = stallId ? `?stall_id=${stallId}` : "";
    return api<DaySessionOut[]>(`/api/v1/day-sessions/current${query}`);
  },
  openDay(stallId: string, openingCashCents: number) {
    return api<DaySessionOut>("/api/v1/day-sessions", "POST", {
      stall_id: stallId,
      opening_cash_cents: openingCashCents,
    }).then(async (created) => {
      const list = await api<DaySessionOut[]>(`/api/v1/day-sessions/current?stall_id=${stallId}`);
      return list.find((item) => item.id === created.id) ?? created;
    });
  },
  sales(
    stallId?: string,
    opts?: {
      dateFrom?: string;
      dateTo?: string;
      daySessionId?: string;
      limit?: number;
      offset?: number;
    },
  ) {
    const params = new URLSearchParams();
    if (stallId) params.set("stall_id", stallId);
    if (opts?.daySessionId) params.set("day_session_id", opts.daySessionId);
    if (opts?.dateFrom) params.set("date_from", opts.dateFrom);
    if (opts?.dateTo) params.set("date_to", opts.dateTo);
    if (opts?.limit != null) params.set("limit", String(clampSalesLimit(opts.limit)));
    if (opts?.offset != null) params.set("offset", String(opts.offset));
    const query = params.toString();
    return api<SaleOut[]>(`/api/v1/sales${query ? `?${query}` : ""}`);
  },
  /** Página ventas hasta agotar o tope de seguridad (2 000). */
  async salesPaged(
    stallId?: string,
    opts?: {
      dateFrom?: string;
      dateTo?: string;
      daySessionId?: string;
      pageSize?: number;
      max?: number;
    },
  ) {
    const pageSize = clampSalesLimit(opts?.pageSize ?? SALES_LIMIT_MAX);
    const max = opts?.max ?? 2000;
    const all: SaleOut[] = [];
    let offset = 0;
    while (all.length < max) {
      const batch = await this.sales(stallId, {
        dateFrom: opts?.dateFrom,
        dateTo: opts?.dateTo,
        daySessionId: opts?.daySessionId,
        limit: pageSize,
        offset,
      });
      all.push(...batch);
      if (batch.length < pageSize) break;
      offset += pageSize;
    }
    return all.slice(0, max);
  },
  getSale(id: string) {
    return api<SaleOut>(`/api/v1/sales/${id}`);
  },
  createSale(body: SaleCreateRequest) {
    return createSaleOnce(body, {
      post: (payload) => api<SaleOut>("/api/v1/sales", "POST", payload),
      get: (id) => api<SaleOut>(`/api/v1/sales/${id}`),
    });
  },
  syncSales(sales: SaleCreateRequest[]) {
    return api<SaleSyncResponse>("/api/v1/sales/sync", "POST", { sales });
  },
  codi(body: unknown) {
    return api<CodiIntentResponse>("/api/v1/payments/codi-intents", "POST", body).then(async (created) => {
      const intent = await api<PaymentIntentOut>(`/api/v1/payments/intents/${created.intent.id}`);
      let sale = created.sale;
      if (intent.sale_id) sale = await api<SaleOut>(`/api/v1/sales/${intent.sale_id}`);
      return { sale, intent };
    });
  },
  verifyIntent(id: string) {
    return api<PaymentIntentOut>(`/api/v1/payments/intents/${id}/verify`, "POST").then(() =>
      api<PaymentIntentOut>(`/api/v1/payments/intents/${id}`),
    );
  },
  credits(status?: string) {
    const query = status ? `?status=${status}` : "";
    return api<CreditOut[]>(`/api/v1/credits${query}`);
  },
  createCredit(body: unknown) {
    return api<CreditOut>("/api/v1/credits", "POST", body).then(async (created) => {
      const list = await api<CreditOut[]>("/api/v1/credits");
      return list.find((item) => item.id === created.id) ?? created;
    });
  },
  payCredit(
    id: string,
    body: { payment_method?: "cash" | "codi"; idempotency_key?: string } = {},
  ) {
    return api<CreditOut>(`/api/v1/credits/${id}/pay`, "POST", {
      payment_method: body.payment_method ?? "cash",
      ...(body.idempotency_key ? { idempotency_key: body.idempotency_key } : {}),
    }).then(async (paid) => {
      const list = await api<CreditOut[]>("/api/v1/credits");
      return list.find((item) => item.id === paid.id) ?? paid;
    });
  },
  expenses(stallId?: string) {
    const query = stallId ? `?stall_id=${stallId}` : "";
    return api<ExpenseOut[]>(`/api/v1/expenses${query}`);
  },
  createExpense(body: unknown) {
    return api<ExpenseOut>("/api/v1/expenses", "POST", body).then(async (created) => {
      const list = await api<ExpenseOut[]>("/api/v1/expenses");
      return list.find((item) => item.id === created.id) ?? created;
    });
  },
  cashCuts(stallId?: string) {
    const query = stallId ? `?stall_id=${stallId}` : "";
    return api<CashCutOut[]>(`/api/v1/cash-cuts${query}`);
  },
  cashCutPreview(daySessionId: string) {
    return api<CashCutPreviewOut>(
      `/api/v1/cash-cuts/preview?day_session_id=${encodeURIComponent(daySessionId)}`,
    );
  },
  createCashCut(body: unknown) {
    return api<CashCutOut>("/api/v1/cash-cuts", "POST", body).then(async (created) => {
      const list = await api<CashCutOut[]>("/api/v1/cash-cuts");
      return list.find((item) => item.id === created.id) ?? created;
    });
  },
  report(
    period: "today" | "yesterday" | "week" | string = "today",
    dateRange?: { dateFrom: string; dateTo: string },
  ) {
    const params = new URLSearchParams();
    if (dateRange) {
      params.set("date_from", dateRange.dateFrom);
      params.set("date_to", dateRange.dateTo);
    } else {
      params.set("period", period);
    }
    return api<ReportSummaryOut>(`/api/v1/reports/summary?${params.toString()}`);
  },
  dailyReport(reportDate?: string) {
    return api<ReportSummaryOut>("/api/v1/reports/daily", "POST", reportDate ? { report_date: reportDate } : {});
  },
  employees(status: "active" | "inactive" | "all" = "active") {
    const query = status === "active" ? "" : `?status=${encodeURIComponent(status)}`;
    return api<EmployeeOut[]>(`/api/v1/employees${query}`);
  },
  createEmployee(body: unknown) {
    return api<EmployeeOut>("/api/v1/employees", "POST", body).then(async (created) => {
      const read = await api<EmployeeOut>(`/api/v1/employees/${created.id}`);
      return { ...read, invite_url: created.invite_url ?? null };
    });
  },
  updateEmployee(id: string, body: unknown) {
    return api<EmployeeOut>(`/api/v1/employees/${id}`, "PATCH", body);
  },
  deactivateEmployee(id: string) {
    return api<EmployeeOut>(`/api/v1/employees/${id}/deactivate`, "POST");
  },
  regenerateCode(id: string) {
    return api<EmployeeOut>(`/api/v1/employees/${id}/regenerate-code`, "POST").then(async (created) => {
      const read = await api<EmployeeOut>(`/api/v1/employees/${id}`);
      return { ...read, invite_url: created.invite_url ?? null };
    });
  },
  attendance() {
    return api<AttendanceListResponse>("/api/v1/attendance");
  },
  checkIn(workDate?: string) {
    return api<AttendanceOut>("/api/v1/attendance/check-in", "POST", workDate ? { work_date: workDate } : {}).then(
      async (created) => {
        const list = await api<AttendanceListResponse>("/api/v1/attendance");
        return list.items.find((item) => item.id === created.id) ?? created;
      },
    );
  },
  respondAttendance(response: "yes" | "no" | "late", workDate?: string) {
    return api<CoverageOut | AttendanceOut>("/api/v1/attendance/respond", "POST", {
      response,
      ...(workDate ? { work_date: workDate } : {}),
    });
  },
  notifications() {
    return api<NotificationListResponse>("/api/v1/notifications");
  },
  pey() {
    return api<PeyIntegrationOut>("/api/v1/integrations/pey");
  },
  savePeyKey(apiKey: string, currentPassword: string) {
    return api<PeyIntegrationOut>("/api/v1/integrations/pey/api-key", "PUT", {
      api_key: apiKey,
      current_password: currentPassword,
    }).then(() => api<PeyIntegrationOut>("/api/v1/integrations/pey"));
  },
  saveClabe(body: Record<string, unknown> & { current_password: string }) {
    return api<PeyIntegrationOut>("/api/v1/integrations/pey/bank-account", "POST", body).then(() =>
      api<PeyIntegrationOut>("/api/v1/integrations/pey"),
    );
  },
  refreshPeyBankAccount() {
    return api<PeyIntegrationOut>("/api/v1/integrations/pey/bank-account/refresh", "POST");
  },
  saveWebhookSecret(secret: string, currentPassword: string) {
    return api<PeyIntegrationOut>("/api/v1/integrations/pey/webhook-secret", "PUT", {
      webhook_secret: secret,
      current_password: currentPassword,
    }).then(() => api<PeyIntegrationOut>("/api/v1/integrations/pey"));
  },
  peyTest001() {
    return api<PaymentIntentOut>("/api/v1/integrations/pey/test-001", "POST");
  },
};
