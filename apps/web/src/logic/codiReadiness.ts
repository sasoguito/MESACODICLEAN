import type { PeyOnboardingStatus } from "@/api/types";

export type CodiReadiness = {
  ready: boolean;
  missing: string[];
};

export const CODI_MSG_EMPLOYEE =
  "CoDi no está disponible por ahora. Cobra en efectivo o avisa al dueño.";
export const CODI_MSG_OWNER = "Falta terminar la conexión con Pey en Cuenta.";
export const INVENTORY_CONFLICT_MSG =
  "No se pudo cobrar. Revisa el inventario de los productos del carrito.";

/** Tras un fallo de CoDi, el empleado no insiste durante 5 minutos. */
export const CODI_EMPLOYEE_COOLDOWN_MS = 5 * 60_000;

const INVENTORY_CODES = new Set([
  "STOCK_CONFLICT",
  "INSUFFICIENT_INVENTORY",
  "INSUFFICIENT_STOCK",
  "CONFLICT",
]);

let employeeCodiBlockedUntil = 0;

/** Marca CoDi no disponible para empleados tras un fallo de cobro. */
export function noteCodiChargeFailure(role: string, now = Date.now()): number {
  if (role === "owner") return employeeCodiBlockedUntil;
  employeeCodiBlockedUntil = now + CODI_EMPLOYEE_COOLDOWN_MS;
  return employeeCodiBlockedUntil;
}

export function getEmployeeCodiBlockedUntil(): number {
  return employeeCodiBlockedUntil;
}

/** Solo tests: reinicia el bloqueo en memoria. */
export function resetEmployeeCodiBlockForTests(): void {
  employeeCodiBlockedUntil = 0;
}

/** A partir de onboarding-status, qué falta para cobrar con CoDi. */
export function codiReadiness(onboarding: PeyOnboardingStatus | null | undefined): CodiReadiness {
  if (!onboarding) {
    return {
      ready: false,
      missing: ["Falta la API key", "Falta la CLABE", "Falta el secreto del webhook"],
    };
  }
  const pey = onboarding.pey;
  const missing: string[] = [];
  if (!pey.api_key_configured) missing.push("Falta la API key");
  if (!pey.clabe_configured) missing.push("Falta la CLABE");
  if (!pey.webhook_configured) missing.push("Falta el secreto del webhook");
  return { ready: missing.length === 0, missing };
}

export type ChargeFailureInput = {
  role: string;
  chargeKind: "cash" | "codi";
  status: number;
  code?: string;
};

/** Mensaje al fallar un cobro: inventario solo en efectivo 409; CoDi por rol. */
export function chargeFailureMessage(input: ChargeFailureInput): string {
  const code = (input.code ?? "").trim();

  if (input.chargeKind === "cash") {
    if (input.status === 409 || INVENTORY_CODES.has(code)) {
      return INVENTORY_CONFLICT_MSG;
    }
    return "No se pudo cobrar.";
  }

  // Cobro CoDi: nunca el texto de inventario, aunque el status sea 409.
  if (input.role === "owner") return CODI_MSG_OWNER;
  return CODI_MSG_EMPLOYEE;
}

export type CodiAvailabilityInput = {
  role: string;
  /** B11: si el perfil lo manda, es la fuente primaria. */
  businessCodiReady?: boolean | null;
  /** Resultado de `codiReadiness(onboarding)` tras consulta exitosa. */
  readiness?: CodiReadiness | null;
  /** HTTP status cuando falló onboarding(); null/undefined = aún no o éxito. */
  onboardingErrorStatus?: number | null;
  cooldownUntil?: number | null;
  now?: number;
};

export type CodiAvailability = {
  available: boolean;
  /** Ya hay respuesta definitiva; no hace falta (o no se debe) consultar onboarding. */
  skipOnboarding: boolean;
  reason: "profile" | "onboarding" | "forbidden" | "cooldown" | "network_unknown" | "ready" | "pending";
};

/**
 * Decide si CoDi debe ofrecerse como disponible.
 * - `business.codi_ready` (B11) gana si viene boolean.
 * - 403 en onboarding (empleado) = no disponible (no "dejar intentar").
 * - Red/timeout = desconocido: dejar intentar.
 * - Cooldown de empleado tras un fallo = no disponible.
 */
export function decideCodiAvailability(input: CodiAvailabilityInput): CodiAvailability {
  const now = input.now ?? Date.now();
  const cooldownUntil = input.cooldownUntil ?? 0;
  const isOwner = input.role === "owner";

  if (!isOwner && cooldownUntil > now) {
    return { available: false, skipOnboarding: true, reason: "cooldown" };
  }

  if (typeof input.businessCodiReady === "boolean") {
    return input.businessCodiReady
      ? { available: true, skipOnboarding: true, reason: "ready" }
      : { available: false, skipOnboarding: true, reason: "profile" };
  }

  const errStatus = input.onboardingErrorStatus;
  if (errStatus != null) {
    // Empleado (u otro) sin permiso a onboarding: no dejar intentar.
    if (errStatus === 403) {
      return { available: false, skipOnboarding: true, reason: "forbidden" };
    }
    // Red / timeout / 5xx: desconocido, dejar intentar.
    return { available: true, skipOnboarding: true, reason: "network_unknown" };
  }

  if (input.readiness) {
    return input.readiness.ready
      ? { available: true, skipOnboarding: true, reason: "ready" }
      : { available: false, skipOnboarding: true, reason: "onboarding" };
  }

  return { available: true, skipOnboarding: false, reason: "pending" };
}

export function codiUnavailableCopy(role: string): string {
  return role === "owner" ? CODI_MSG_OWNER : CODI_MSG_EMPLOYEE;
}
