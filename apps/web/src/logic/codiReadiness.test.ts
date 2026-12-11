import assert from "node:assert/strict";
import test from "node:test";

import type { PeyOnboardingStatus } from "@/api/types.ts";
import {
  chargeFailureMessage,
  CODI_EMPLOYEE_COOLDOWN_MS,
  CODI_MSG_EMPLOYEE,
  CODI_MSG_OWNER,
  CODI_MSG_PENDING_CLABE_EMPLOYEE,
  CODI_MSG_PENDING_CLABE_OWNER,
  codiReadiness,
  codiUnavailableCopy,
  decideCodiAvailability,
  INVENTORY_CONFLICT_MSG,
  noteCodiChargeFailure,
  PEY_PENDING_CLABE_BANNER,
  peyPhaseSummary,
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
  assert.deepEqual(codiReadiness(status()), { ready: true, phase: "ready", missing: [] });
});

test("codiReadiness lista faltantes en español", () => {
  const result = codiReadiness(
    status({ api_key_configured: false, clabe_configured: false, webhook_configured: false }),
  );
  assert.equal(result.ready, false);
  assert.equal(result.phase, "incomplete");
  assert.deepEqual(result.missing, [
    "Falta la API key",
    "Falta la CLABE",
    "Falta el secreto del webhook",
  ]);
});

test("codiReadiness sin onboarding no inventa faltantes", () => {
  assert.equal(codiReadiness(null).ready, false);
  assert.equal(codiReadiness(null).phase, "incomplete");
  assert.deepEqual(codiReadiness(null).missing, []);
});

test("codiReadiness: API key + webhook sin CLABE → pending_clabe", () => {
  const result = codiReadiness(status({ clabe_configured: false }));
  assert.equal(result.ready, false);
  assert.equal(result.phase, "pending_clabe");
  assert.deepEqual(result.missing, ["Falta la CLABE"]);
});

test("codiReadiness: CLABE PENDING → pending_clabe aunque clabe_configured", () => {
  const result = codiReadiness(
    status({ clabe_configured: true, codi_status: "PENDING", linked: false }),
  );
  assert.equal(result.ready, false);
  assert.equal(result.phase, "pending_clabe");
  assert.ok(result.missing.includes("Falta la CLABE"));
});

test("codiReadiness: business.pey_status pending_clabe gana", () => {
  const result = codiReadiness(status(), { pey_status: "pending_clabe", codi_ready: false });
  assert.equal(result.phase, "pending_clabe");
  assert.equal(result.ready, false);
});

test("codiReadiness: business.codi_ready true → ready", () => {
  assert.equal(codiReadiness(null, { codi_ready: true }).phase, "ready");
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

test("decideCodiAvailability: pending_clabe bloquea CoDi", () => {
  assert.deepEqual(
    decideCodiAvailability({ role: "owner", businessPeyStatus: "pending_clabe" }),
    { available: false, skipOnboarding: true, reason: "pending_clabe" },
  );
  assert.deepEqual(
    decideCodiAvailability({
      role: "employee",
      readiness: { ready: false, phase: "pending_clabe", missing: ["Falta la CLABE"] },
    }),
    { available: false, skipOnboarding: true, reason: "pending_clabe" },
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
      readiness: { ready: false, phase: "incomplete", missing: ["Falta la API key"] },
    }).available,
    false,
  );
});

test("decideCodiAvailability: cooldown de empleado", () => {
  resetEmployeeCodiBlockForTests();
  const until = noteCodiChargeFailure("employee", 1_000);
  assert.equal(until, 1_000 + CODI_EMPLOYEE_COOLDOWN_MS);
  assert.equal(
    decideCodiAvailability({
      role: "employee",
      businessCodiReady: true,
      cooldownUntil: until,
      now: 1_000 + 1,
    }).available,
    false,
  );
  resetEmployeeCodiBlockForTests();
});

test("codiUnavailableCopy pending_clabe distingue rol", () => {
  assert.equal(codiUnavailableCopy("owner", "pending_clabe"), CODI_MSG_PENDING_CLABE_OWNER);
  assert.equal(codiUnavailableCopy("employee", "pending_clabe"), CODI_MSG_PENDING_CLABE_EMPLOYEE);
});

test("peyPhaseSummary pending_clabe usa banner ámbar", () => {
  assert.equal(peyPhaseSummary("pending_clabe", ["Falta la CLABE"]), PEY_PENDING_CLABE_BANNER);
  assert.equal(peyPhaseSummary("ready", []), "CoDi listo");
});
