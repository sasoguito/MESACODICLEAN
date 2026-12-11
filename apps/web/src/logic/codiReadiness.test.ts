import assert from "node:assert/strict";
import test from "node:test";

import type { PeyOnboardingStatus } from "@/api/types.ts";
import {
  chargeFailureMessage,
  CODI_EMPLOYEE_COOLDOWN_MS,
  CODI_MSG_EMPLOYEE,
  CODI_MSG_OWNER,
  codiReadiness,
  decideCodiAvailability,
  INVENTORY_CONFLICT_MSG,
  noteCodiChargeFailure,
  resetEmployeeCodiBlockForTests,
} from "./codiReadiness.ts";

function status(overrides: Partial<PeyOnboardingStatus["pey"]> = {}): PeyOnboardingStatus {
  return {
    state: "setup",
    state_label: "Setup",
    next_step: null,
    title: "Pey",
    message: "",
    portal_finance_url: "",
    portal_developers_url: "",
    steps: [],
    pey: {
      api_key_configured: true,
      api_key_masked: "****",
      clabe_configured: true,
      clabe_masked: "****",
      codi_status: "ready",
      webhook_configured: true,
      linked: true,
      ...overrides,
    },
  };
}

test("codiReadiness ready cuando Pey está completo", () => {
  assert.deepEqual(codiReadiness(status()), { ready: true, missing: [] });
});

test("codiReadiness lista faltantes en español", () => {
  const result = codiReadiness(
    status({ api_key_configured: false, clabe_configured: false, webhook_configured: false }),
  );
  assert.equal(result.ready, false);
  assert.deepEqual(result.missing, [
    "Falta la API key",
    "Falta la CLABE",
    "Falta el secreto del webhook",
  ]);
});

test("codiReadiness sin onboarding marca todo faltante", () => {
  assert.equal(codiReadiness(null).ready, false);
  assert.equal(codiReadiness(null).missing.length, 3);
});

test("chargeFailureMessage: efectivo 409 usa inventario", () => {
  assert.equal(
    chargeFailureMessage({ role: "employee", chargeKind: "cash", status: 409, code: "CONFLICT" }),
    INVENTORY_CONFLICT_MSG,
  );
  assert.equal(
    chargeFailureMessage({ role: "owner", chargeKind: "cash", status: 409 }),
    INVENTORY_CONFLICT_MSG,
  );
});

test("chargeFailureMessage: CoDi nunca usa inventario aunque sea 409", () => {
  assert.equal(
    chargeFailureMessage({
      role: "employee",
      chargeKind: "codi",
      status: 409,
      code: "CONFLICT",
    }),
    CODI_MSG_EMPLOYEE,
  );
  assert.equal(
    chargeFailureMessage({
      role: "owner",
      chargeKind: "codi",
      status: 409,
      code: "PEY_NOT_CONFIGURED",
    }),
    CODI_MSG_OWNER,
  );
  assert.equal(
    chargeFailureMessage({ role: "employee", chargeKind: "codi", status: 400, code: "CODI_NOT_READY" }),
    CODI_MSG_EMPLOYEE,
  );
});

test("decideCodiAvailability: business.codi_ready es fuente primaria", () => {
  assert.deepEqual(
    decideCodiAvailability({ role: "employee", businessCodiReady: false }),
    { available: false, skipOnboarding: true, reason: "profile" },
  );
  assert.deepEqual(
    decideCodiAvailability({ role: "owner", businessCodiReady: true }),
    { available: true, skipOnboarding: true, reason: "ready" },
  );
});

test("decideCodiAvailability: 403 de onboarding no deja intentar", () => {
  assert.deepEqual(
    decideCodiAvailability({ role: "employee", onboardingErrorStatus: 403 }),
    { available: false, skipOnboarding: true, reason: "forbidden" },
  );
});

test("decideCodiAvailability: red deja intentar; onboarding incompleto bloquea", () => {
  assert.equal(
    decideCodiAvailability({ role: "employee", onboardingErrorStatus: 0 }).available,
    true,
  );
  assert.equal(
    decideCodiAvailability({
      role: "owner",
      readiness: codiReadiness(status({ clabe_configured: false })),
    }).available,
    false,
  );
  assert.equal(
    decideCodiAvailability({ role: "owner", readiness: codiReadiness(status()) }).available,
    true,
  );
});

test("decideCodiAvailability: cooldown de empleado bloquea 5 min", () => {
  resetEmployeeCodiBlockForTests();
  const now = 1_000_000;
  const until = noteCodiChargeFailure("employee", now);
  assert.equal(until, now + CODI_EMPLOYEE_COOLDOWN_MS);
  assert.deepEqual(
    decideCodiAvailability({
      role: "employee",
      businessCodiReady: true,
      cooldownUntil: until,
      now: now + 60_000,
    }),
    { available: false, skipOnboarding: true, reason: "cooldown" },
  );
  assert.equal(
    decideCodiAvailability({
      role: "employee",
      businessCodiReady: true,
      cooldownUntil: until,
      now: until,
    }).available,
    true,
  );
  // Dueño no entra en cooldown.
  assert.equal(noteCodiChargeFailure("owner", now), until);
  resetEmployeeCodiBlockForTests();
});
