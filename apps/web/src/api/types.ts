export type UserOut = {
  id: string;
  business_id: string;
  email: string | null;
  role: string;
  employee_id: string | null;
  is_active: boolean;
  created_at: string;
};

export type BusinessOut = {
  id: string;
  name: string;
  mode: "solo" | "colaborativo" | string;
  owner_name: string;
  owner_phone: string;
  backup_phone?: string | null;
  photo_url: string | null;
  street: string | null;
  state: string | null;
  colony: string | null;
  municipality: string | null;
  postal_code: string | null;
  reference: string | null;
  business_phone: string | null;
  timezone: string;
  /** B11: si el backend lo manda, indica si CoDi/Pey está listo para cobrar. */
  codi_ready?: boolean;
  /** B11 granular: disconnected | pending_clabe | ready. */
  pey_status?: "disconnected" | "pending_clabe" | "ready";
};

export type EmployeeOut = {
  id: string;
  business_id: string;
  full_name: string;
  nickname: string;
  phone: string;
  photo_url: string | null;
  default_stall_id: string | null;
  can_sell: boolean;
  can_log_waste_expense: boolean;
  can_log_merchandise: boolean;
  is_trusted: boolean;
  code: string;
  status: string;
  /** Solo viene en el alta (`EmployeeCreatedOut`); no en listados. */
  invite_url?: string | null;
};

export type AuthResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: UserOut;
  business: BusinessOut;
  employee: EmployeeOut | null;
};

export type MeResponse = {
  user: UserOut;
  business: BusinessOut;
  employee: EmployeeOut | null;
};

export type StallOut = {
  id: string;
  business_id: string;
  name: string;
  address: string | null;
  is_active: boolean;
};

export type ProductOut = {
  id: string;
  business_id: string;
  name: string;
  price_cents: number;
  category: string | null;
  photo_url: string | null;
  is_available: boolean;
  archived_at?: string | null;
};

export type StockLevelOut = {
  id: string;
  stall_id: string;
  product_id: string;
  quantity: number;
};

export type DaySessionOut = {
  id: string;
  stall_id: string;
  status: string;
  opening_cash_cents: number;
  closed_at: string | null;
};

export type SaleItemOut = {
  id: string;
  product_id: string | null;
  product_name: string;
  unit_price_cents: number;
  quantity: number;
  line_total_cents: number;
};

export type SaleOut = {
  id: string;
  stall_id: string;
  day_session_id: string;
  folio: string;
  status: string;
  payment_method: string;
  total_cents: number;
  amount_received_cents: number;
  change_cents: number;
  created_at: string;
  items: SaleItemOut[];
};

export type SaleItemRequest = {
  product_id: string;
  quantity: number;
};

export type CreditSaleDetails = {
  customer_name: string;
  due_date: string;
  note?: string | null;
  customer_phone?: string | null;
};

export type SaleCreateRequest = {
  stall_id: string;
  day_session_id: string;
  items: SaleItemRequest[];
  amount_received_cents: number;
  idempotency_key: string;
  payment_method?: "cash" | "codi" | "credit";
  credit?: CreditSaleDetails | null;
  client_created_at?: string | null;
  offline?: boolean;
};

export type SaleSyncResult = {
  idempotency_key: string;
  status: "created" | "duplicate" | "error" | string;
  sale: SaleOut | null;
  detail: string | null;
};

export type SaleSyncResponse = {
  results: SaleSyncResult[];
};

export type CreditOut = {
  id: string;
  customer_name: string;
  customer_phone?: string | null;
  amount_cents: number;
  due_date: string;
  status: "pending" | "paid" | string;
  note: string | null;
  sale_id?: string | null;
  collected_payment_method?: "cash" | "codi" | string | null;
  paid_at?: string | null;
};

export type ExpenseOut = {
  id: string;
  stall_id: string;
  amount_cents: number;
  concept: string;
  category: string | null;
  payment_source: string;
  note: string | null;
  created_at: string;
};

export type CashCutOut = {
  id: string;
  business_id?: string;
  day_session_id: string;
  stall_id: string;
  expected_cash_cents: number;
  expected_codi_cents?: number;
  expected_card_cents?: number;
  counted_cash_cents: number;
  difference_cents: number;
  result: string;
  reason?: string | null;
  closed_by_user_id?: string | null;
  created_at: string;
};

export type CashCutPreviewOut = {
  expected_cash_cents: number;
  expected_codi_cents: number;
  por_conciliar_cents: number;
  por_conciliar_count: number;
  expected_card_cents: number;
  opening_cash_cents: number;
  /** Net cash movement today (excludes fondo). */
  today_cash_cents: number;
  /** Net cash from prior calendar days in this open session (excludes fondo). */
  prior_cash_cents: number;
};

export type PaymentIntentOut = {
  id: string;
  sale_id: string | null;
  status: string;
  amount_cents: number;
  qr_string: string;
  qr_image_base64: string | null;
  expires_at?: string | null;
  sale_status?: string | null;
  paid_at?: string | null;
  /** Banxico SPEI tracking key when Pey confirms the payment. */
  tracking_key?: string | null;
  provider_transaction_id?: string | null;
};

export type CodiIntentResponse = {
  sale: SaleOut | null;
  intent: PaymentIntentOut;
};

export type ReportSummaryOut = {
  sales: {
    total_cents: number;
    sales_count: number;
    cash_cents: number;
    codi_cents: number;
    card_cents?: number;
    por_conciliar_cents?: number;
    por_conciliar_count?: number;
  };
  expenses: { total_cents: number; count: number };
  waste: { units: number; total_cents: number };
  utility_cents: number;
  /** Límites del periodo (contrato); F23 compara contra America/Mexico_City. */
  start?: string | null;
  end?: string | null;
  timezone?: string | null;
  top_products?: { product_id?: string; name?: string; product_name?: string; units?: number; total_cents?: number }[];
};

export type PeyIntegrationOut = {
  business_id?: string;
  api_key_configured: boolean;
  api_key_masked: string | null;
  clabe_configured: boolean;
  clabe_masked: string | null;
  clabe_last4?: string | null;
  account_holder?: string | null;
  bank_entity?: string | null;
  codi_status: string | null;
  webhook_configured?: boolean;
  webhook_url?: string | null;
  linked: boolean;
};

export type PeyGuideStep = {
  key: string;
  title: string;
  description: string;
  status: "done" | "current" | "pending" | "error" | string;
  action: string | null;
};

export type PeyOnboardingStatus = {
  state: string;
  state_label: string;
  next_step: string | null;
  title: string;
  message: string;
  portal_finance_url: string;
  portal_developers_url: string;
  pey: PeyIntegrationOut;
  steps: PeyGuideStep[];
  verification_intent?: PaymentIntentOut | null;
};

export type WhatsAppContactOut = {
  name: string;
  phone: string;
  nickname: string;
};

export type WhatsAppStatusOut = {
  configured: boolean;
  whatsapp_number_masked: string | null;
  contacts: WhatsAppContactOut[];
};

export type AttendanceOut = {
  id: string;
  business_id: string;
  employee_id: string;
  stall_id: string | null;
  work_date: string;
  status: string;
  checked_in_at: string | null;
  covered_by_employee_id?: string | null;
};

export type AttendanceListResponse = {
  items: AttendanceOut[];
};

export type CoverageOut = {
  attendance: AttendanceOut;
  coverage_url: string | null;
};

export type NotificationOut = {
  id: string;
  trigger: string;
  channel: string;
  title: string;
  body: string;
  status: string;
  read_at: string | null;
  created_at: string;
};

export type NotificationListResponse = {
  items: NotificationOut[];
};

export type InventoryMovementOut = {
  id: string;
  business_id: string;
  stall_id: string;
  product_id: string | null;
  movement_type: string;
  quantity_delta: number;
  boxes: number | null;
  box_units: number | null;
  box_type: string | null;
  reason: string | null;
  note: string | null;
  sale_id: string | null;
  created_by_user_id: string | null;
  actor_name?: string | null;
  created_at: string;
};

export type InventoryResult = {
  movement: InventoryMovementOut | { id: string; quantity_delta: number; reason: string | null };
  stock: StockLevelOut;
};

export const CATEGORIES = [
  "Comida",
  "Bebida",
  "Accesorio",
  "Ropa",
  "Electrónica",
  "Belleza",
  "Hogar",
  "Otro",
] as const;

export const WASTE_REASONS = [
  { id: "roto", label: "Roto" },
  { id: "vencido", label: "Vencido" },
  { id: "consumo_empleado", label: "Consumo" },
  { id: "robo", label: "Robo" },
  { id: "otro", label: "Otro" },
] as const;

export const BOX_SIZES = ["20", "10", "5", "personalizada"] as const;
