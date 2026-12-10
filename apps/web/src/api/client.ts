import type {
  AuthResponse,
  BusinessOut,
  CashCutOut,
  CodiIntentResponse,
  CreditOut,
  DaySessionOut,
  EmployeeOut,
  ExpenseOut,
  InventoryResult,
  MeResponse,
  PaymentIntentOut,
  PeyIntegrationOut,
  ProductOut,
  ReportSummaryOut,
  SaleOut,
  StallOut,
  StockLevelOut,
} from "@/api/types";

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

const COPY: Record<string, string> = {
  ERROR_DUENO_NO_VENDE: "En modo Colaborativo el dueño supervisa y no vende.",
  EMPLEADO_SIN_PUESTO: "Este empleado no tiene puesto asignado.",
  SOLO_PUESTO_ASIGNADO: "Solo puedes operar en tu puesto.",
};

let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setTokens(access: string | null, refresh: string | null) {
  accessToken = access;
  refreshToken = refresh;
}

export function getRefreshToken() {
  return refreshToken;
}

function messageFromDetail(detail: unknown, status: number): { code: string; message: string } {
  if (typeof detail === "string") {
    return { code: detail, message: COPY[detail] ?? detail };
  }
  if (Array.isArray(detail)) {
    const text = detail
      .map((item) => (item && typeof item === "object" && "msg" in item ? String(item.msg) : ""))
      .filter(Boolean)
      .join(" ");
    return { code: "VALIDATION", message: text || "Revisa los datos." };
  }
  return { code: `HTTP_${status}`, message: "No se pudo completar la acción." };
}

async function raw<T>(path: string, method: string, body?: unknown, auth = true): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "RED", "Sin conexión con MESA.");
  }
  if (response.status === 204) return undefined as T;
  const payload = (await response.json().catch(() => null)) as { detail?: unknown } | null;
  if (!response.ok) {
    const parsed = messageFromDetail(payload?.detail, response.status);
    throw new ApiError(response.status, parsed.code, parsed.message);
  }
  return payload as T;
}

async function refreshSession(): Promise<boolean> {
  if (!refreshToken) return false;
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
        return true;
      } catch {
        accessToken = null;
        refreshToken = null;
        return false;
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
      const ok = await refreshSession();
      if (ok) return raw<T>(path, method, body, auth);
    }
    throw error;
  }
}

async function postThenGet<T extends { id: string }>(path: string, body: unknown): Promise<T> {
  const created = await api<T>(path, "POST", body);
  return api<T>(`${path}/${created.id}`);
}

export const mesa = {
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
  updateBusiness(body: unknown) {
    return api<BusinessOut>("/api/v1/businesses/me", "PATCH", body).then(async (updated) => {
      const read = await api<BusinessOut>("/api/v1/businesses/me");
      return read.id === updated.id ? read : updated;
    });
  },
  stalls() {
    return api<StallOut[]>("/api/v1/stalls");
  },
  createStall(body: { name: string; address?: string | null }) {
    return postThenGet<StallOut>("/api/v1/stalls", body);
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
  sales(stallId?: string) {
    const query = stallId ? `?stall_id=${stallId}` : "";
    return api<SaleOut[]>(`/api/v1/sales${query}`);
  },
  createSale(body: unknown) {
    return postThenGet<SaleOut>("/api/v1/sales", body);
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
  payCredit(id: string) {
    return api<CreditOut>(`/api/v1/credits/${id}/pay`, "POST").then(async (paid) => {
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
  createCashCut(body: unknown) {
    return api<CashCutOut>("/api/v1/cash-cuts", "POST", body).then(async (created) => {
      const list = await api<CashCutOut[]>("/api/v1/cash-cuts");
      return list.find((item) => item.id === created.id) ?? created;
    });
  },
  report() {
    return api<ReportSummaryOut>("/api/v1/reports/summary?period=today");
  },
  employees() {
    return api<EmployeeOut[]>("/api/v1/employees");
  },
  createEmployee(body: unknown) {
    return api<EmployeeOut>("/api/v1/employees", "POST", body).then((created) =>
      api<EmployeeOut>(`/api/v1/employees/${created.id}`),
    );
  },
  regenerateCode(id: string) {
    return api<EmployeeOut>(`/api/v1/employees/${id}/regenerate-code`, "POST").then(() =>
      api<EmployeeOut>(`/api/v1/employees/${id}`),
    );
  },
  pey() {
    return api<PeyIntegrationOut>("/api/v1/integrations/pey");
  },
  savePeyKey(apiKey: string) {
    return api<PeyIntegrationOut>("/api/v1/integrations/pey/api-key", "PUT", { api_key: apiKey }).then(() =>
      api<PeyIntegrationOut>("/api/v1/integrations/pey"),
    );
  },
  saveClabe(body: unknown) {
    return api<PeyIntegrationOut>("/api/v1/integrations/pey/bank-account", "POST", body).then(() =>
      api<PeyIntegrationOut>("/api/v1/integrations/pey"),
    );
  },
};
