import assert from "node:assert/strict";
import test from "node:test";

import type { PeyOnboardingStatus } from "@/api/types.ts";
import { codiReadiness } from "./codiReadiness.ts";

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
