/** Mensajes amigables; nunca mostrar el código técnico al usuario. */
export const COPY: Record<string, string> = {
  ERROR_DUENO_NO_VENDE: "En modo Colaborativo el dueño supervisa y no vende.",
  EMPLEADO_SIN_PUESTO: "Este empleado no tiene puesto asignado.",
  SOLO_PUESTO_ASIGNADO: "Solo puedes operar en tu puesto.",
  INVALID_CREDENTIALS: "Correo o contraseña incorrectos.",
  CREDENTIALS_INVALID: "Correo o contraseña incorrectos.",
  INVALID_PASSWORD: "Correo o contraseña incorrectos.",
  WRONG_PASSWORD: "Correo o contraseña incorrectos.",
  USER_NOT_FOUND: "No encontramos una cuenta con ese correo.",
  EMAIL_TAKEN: "Ese correo ya está registrado.",
  EMAIL_ALREADY_EXISTS: "Ese correo ya está registrado.",
  INVALID_CODE:
    "Código no reconocido. Pídele al dueño tu código personal de empleado (ej. MESA-NOMBRE-1234).",
  CODIGO_INVALIDO:
    "Código no reconocido. Pídele al dueño tu código personal de empleado (ej. MESA-NOMBRE-1234).",
  EMPLOYEE_CODE_INVALID:
    "Código no reconocido. Pídele al dueño tu código personal de empleado (ej. MESA-NOMBRE-1234).",
  EMPLOYEE_NOT_FOUND:
    "Código no reconocido. Pídele al dueño tu código personal de empleado (ej. MESA-NOMBRE-1234).",
  EMPLOYEE_INACTIVE: "Ese empleado ya no está activo.",
  EMPLEADO_INACTIVO: "Ese empleado ya no está activo.",
  TOKEN_EXPIRED: "Tu sesión caducó. Vuelve a entrar.",
  TOKEN_INVALID: "Tu sesión no es válida. Vuelve a entrar.",
  UNAUTHORIZED: "Necesitas iniciar sesión.",
  FORBIDDEN: "No tienes permiso para esta acción.",
  NOT_FOUND: "No encontramos eso.",
  CONFLICT: "Eso ya existe o está en conflicto.",
  STOCK_CONFLICT: "No se pudo cobrar. Revisa el inventario de los productos del carrito.",
  INSUFFICIENT_INVENTORY: "No se pudo cobrar. Revisa el inventario de los productos del carrito.",
  RATE_LIMITED: "Demasiados intentos. Espera un momento.",
  VALIDATION: "Revisa los datos.",
  TIMEOUT: "La petición tardó demasiado. Intenta de nuevo.",
  RED: "Sin conexión con MESA.",
  CLABE_INVALID: "La CLABE no es válida.",
  CLABE_REQUIRED: "Falta terminar la conexión con Pey en Cuenta.",
  WEBHOOK_SECRET_REQUIRED: "Falta terminar la conexión con Pey en Cuenta.",
  API_KEY_REQUIRED: "Falta configurar tu API key de Pey en Cuenta",
  PEY_API_KEY_REQUIRED: "Falta configurar tu API key de Pey en Cuenta",
  PEY_API_KEY_REQUERIDA: "Falta configurar tu API key de Pey en Cuenta",
  PEY_NOT_CONFIGURED: "Falta terminar la conexión con Pey en Cuenta.",
  PEY_NOT_READY: "Falta terminar la conexión con Pey en Cuenta.",
  CODI_NOT_READY: "Falta terminar la conexión con Pey en Cuenta.",
  CODI_NOT_CONFIGURED: "Falta terminar la conexión con Pey en Cuenta.",
  INTEGRATION_NOT_READY: "Falta terminar la conexión con Pey en Cuenta.",
  PAYMENT_PROVIDER_NOT_READY: "Falta terminar la conexión con Pey en Cuenta.",
  CODI_UNAVAILABLE: "CoDi no está disponible por ahora. Cobra en efectivo o avisa al dueño.",
  DAY_SESSION_CLOSED: "El día ya está cerrado.",
  DAY_SESSION_OPEN: "Ya hay un día abierto en este puesto.",
  STALL_REQUIRED: "Elige un puesto.",
  STALL_HAS_OPEN_DAY: "Cierra el día abierto de este puesto antes de desactivarlo.",
  LAST_ACTIVE_STALL: "No puedes desactivar el último puesto activo.",
  PRODUCT_UNAVAILABLE: "Ese producto no está disponible.",
  INSUFFICIENT_STOCK: "No hay suficiente inventario.",
  PRODUCT_HAS_SALES: "Este producto tiene ventas. No se puede eliminar; márcalo agotado.",
  PRODUCT_HAS_HISTORY: "Este producto tiene historial. No se puede eliminar; márcalo agotado.",
  PRODUCT_IN_USE: "Este producto está en uso. No se puede eliminar; márcalo agotado.",
  CANNOT_DELETE_PRODUCT: "No se pudo eliminar el producto. Prueba marcarlo agotado.",
  PRODUCT_REFERENCED: "Este producto está ligado a ventas o inventario. Márcalo agotado.",
};

export function fallbackByStatus(status: number): string {
  if (status === 401) return "Correo, contraseña o código incorrectos.";
  if (status === 403) return "No tienes permiso para esta acción.";
  if (status === 404) return "No encontramos eso.";
  if (status === 409) return "Eso ya existe o está en conflicto.";
  if (status === 422) return "Revisa los datos.";
  if (status === 429) return "Demasiados intentos. Espera un momento.";
  if (status >= 500) return "MESA está fallando. Intenta en un momento.";
  if (status === 0) return "Sin conexión con MESA.";
  return "No se pudo completar la acción.";
}

export function looksLikeErrorCode(value: string): boolean {
  return /^[A-Z][A-Z0-9_]{2,}$/.test(value.trim());
}

export function messageFromDetail(detail: unknown, status: number): { code: string; message: string } {
  if (typeof detail === "string") {
    const trimmed = detail.trim();
    if (COPY[trimmed]) return { code: trimmed, message: COPY[trimmed]! };
    if (looksLikeErrorCode(trimmed)) return { code: trimmed, message: fallbackByStatus(status) };
    return { code: `HTTP_${status}`, message: trimmed || fallbackByStatus(status) };
  }
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    const record = detail as { code?: unknown; message?: unknown; msg?: unknown; detail?: unknown };
    const code =
      typeof record.code === "string" ? record.code : typeof record.detail === "string" ? record.detail : "";
    const msg =
      typeof record.message === "string" ? record.message : typeof record.msg === "string" ? record.msg : "";
    if (code && COPY[code]) return { code, message: COPY[code]! };
    if (msg && !looksLikeErrorCode(msg)) return { code: code || `HTTP_${status}`, message: msg };
    if (code && looksLikeErrorCode(code)) return { code, message: fallbackByStatus(status) };
  }
  if (Array.isArray(detail)) {
    const text = detail
      .map((item) => (item && typeof item === "object" && "msg" in item ? String(item.msg) : ""))
      .filter(Boolean)
      .join(" ");
    return { code: "VALIDATION", message: text || COPY.VALIDATION! };
  }
  return { code: `HTTP_${status}`, message: fallbackByStatus(status) };
}

export function translateApiDetail(detail: unknown, status = 400): string {
  return messageFromDetail(detail, status).message;
}
