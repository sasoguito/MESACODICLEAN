import type { PeyOnboardingStatus } from "@/api/types";
import { peyStepsSummary } from "./peySteps.ts";

export type PeyStatus = "disconnected" | "pending_clabe" | "ready";

export type CodiPhase = "ready" | "pending_clabe" | "incomplete";

export type CodiReadiness = {
  ready: boolean;
  /** ready = CoDi cobrable; pending_clabe = Pey vinculado, CLABE en validación; incomplete = faltan pasos. */
  phase: CodiPhase;
  missing: string[];
};

export const CODI_MSG_EMPLOYEE =
  "CoDi no está disponible por ahora. Cobra en efectivo o avisa al dueño.";
export const CODI_MSG_OWNER = "Falta terminar la conexión con Pey en Cuenta.";
export const CODI_MSG_PENDING_CLABE_OWNER =
  "Tu cuenta Pey ya está vinculada, pero tu CLABE sigue en validación para recibir CoDi. Cobra en efectivo mientras tanto.";
export const CODI_MSG_PENDING_CLABE_EMPLOYEE =
  "CoDi está en proceso de activación por validación de CLABE. Cobra en efectivo.";
export const INVENTORY_CONFLICT_MSG =
  "No se pudo cobrar. Revisa el inventario de los productos del carrito.";
export const PEY_PENDING_CLABE_BANNER =
  "CLABE en validación bancaria (hasta 5 días hábiles)";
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

export type BusinessCodiHints = {
  codi_ready?: boolean | null;
  pey_status?: PeyStatus | null;
};

function phaseFromMissing(missing: string[]): CodiPhase {
  if (missing.length === 0) return "ready";
  const onlyClabe =
    missing.length === 1 && missing[0] === "Falta la CLABE";
  if (onlyClabe) return "pending_clabe";
  return "incomplete";
}

/**
 * A partir de onboarding-status (y opcionalmente business del perfil), qué falta para CoDi.
 * `business.pey_status` / `codi_ready` ganan cuando el backend los manda.
 */
export function codiReadiness(
  onboarding: PeyOnboardingStatus | null | undefined,
  business?: BusinessCodiHints | null,
): CodiReadiness {
  if (business?.pey_status === "ready" || business?.codi_ready === true) {
    return { ready: true, phase: "ready", missing: [] };
  }
  if (business?.pey_status === "pending_clabe") {
    return { ready: false, phase: "pending_clabe", missing: ["Falta la CLABE"] };
  }
  if (business?.pey_status === "disconnected" && business.codi_ready === false) {
    // Perfil dice desconectado: aún calculamos missing desde onboarding si existe.
  }

  if (!onboarding) {
    // Sin payload: no inventar "Falta la API key" (red / desconocido).
    return { ready: false, phase: "incomplete", missing: [] };
  }

  const pey = onboarding.pey;
  const missing: string[] = [];
  if (!pey.api_key_configured) missing.push("Falta la API key");
  const codiStatus = (pey.codi_status || "").toUpperCase();
  const clabePending =
    Boolean(pey.clabe_configured) &&
    (codiStatus === "PENDING" || codiStatus === "PROCESSING");
  if (!pey.clabe_configured || clabePending) missing.push("Falta la CLABE");
  if (!pey.webhook_configured) missing.push("Falta el secreto del webhook");

  // API key + webhook listos, CLABE ausente o en validación → pending_clabe.
  if (
    pey.api_key_configured &&
    pey.webhook_configured &&
    (!pey.clabe_configured || clabePending)
  ) {
    return { ready: false, phase: "pending_clabe", missing };
  }

  const phase = phaseFromMissing(missing);
  return { ready: phase === "ready", phase, missing };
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
  businessPeyStatus?: PeyStatus | null;
  /** Resultado de `codiReadiness(onboarding, business)` tras consulta exitosa. */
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
  reason:
    | "profile"
    | "onboarding"
    | "forbidden"
    | "cooldown"
    | "network_unknown"
    | "ready"
    | "pending"
    | "pending_clabe";
};

/**
 * Decide si CoDi debe ofrecerse como disponible.
 * - `business.pey_status` / `codi_ready` (B11) ganan si vienen del perfil.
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

  if (input.businessPeyStatus === "ready" || input.businessCodiReady === true) {
    return { available: true, skipOnboarding: true, reason: "ready" };
  }
  if (input.businessPeyStatus === "pending_clabe") {
    return { available: false, skipOnboarding: true, reason: "pending_clabe" };
  }
  if (typeof input.businessCodiReady === "boolean") {
    return input.businessCodiReady
      ? { available: true, skipOnboarding: true, reason: "ready" }
      : { available: false, skipOnboarding: true, reason: "profile" };
  }

  const errStatus = input.onboardingErrorStatus;
  if (errStatus != null) {
    if (errStatus === 403) {
      return { available: false, skipOnboarding: true, reason: "forbidden" };
    }
    return { available: true, skipOnboarding: true, reason: "network_unknown" };
  }

  if (input.readiness) {
    if (input.readiness.phase === "ready") {
      return { available: true, skipOnboarding: true, reason: "ready" };
    }
    if (input.readiness.phase === "pending_clabe") {
      return { available: false, skipOnboarding: true, reason: "pending_clabe" };
    }
    return { available: false, skipOnboarding: true, reason: "onboarding" };
  }

  return { available: true, skipOnboarding: false, reason: "pending" };
}

export function codiUnavailableCopy(
  role: string,
  phase: CodiPhase | "pending_clabe" | null = null,
): string {
  if (phase === "pending_clabe") {
    return role === "owner" ? CODI_MSG_PENDING_CLABE_OWNER : CODI_MSG_PENDING_CLABE_EMPLOYEE;
  }
  return role === "owner" ? CODI_MSG_OWNER : CODI_MSG_EMPLOYEE;
}

/** Resumen de tarjeta Pey a partir de la fase. */
export function peyPhaseSummary(phase: CodiPhase, missing: string[]): string {
  if (phase === "ready") return "CoDi listo";
  if (phase === "pending_clabe") return PEY_PENDING_CLABE_BANNER;
  // Sin missing concretos (p. ej. onboarding aún no cargado): no inventar pasos.
  if (missing.length === 0) return "Pey sin configurar";
  return peyStepsSummary(missing);
}
