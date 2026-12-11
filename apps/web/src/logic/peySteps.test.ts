import assert from "node:assert/strict";
import test from "node:test";

import { codiReadiness, peyPhaseSummary } from "./codiReadiness.ts";
import { peyStepsSummary } from "./peySteps.ts";

test("peyStepsSummary: sin faltantes → CoDi listo", () => {
  assert.equal(peyStepsSummary([]), "CoDi listo");
});

test("peyStepsSummary: un paso en singular", () => {
  assert.equal(peyStepsSummary(["Falta la CLABE"]), "Te falta 1 paso: CLABE");
});

test("peyStepsSummary: dos pasos con y", () => {
  assert.equal(
    peyStepsSummary(["Falta la API key", "Falta el secreto del webhook"]),
    "Te faltan 2 pasos: API key y webhook",
  );
});

test("peyStepsSummary: tres pasos con comas y y", () => {
  assert.equal(
    peyStepsSummary([
      "Falta la API key",
      "Falta la CLABE",
      "Falta el secreto del webhook",
    ]),
    "Te faltan 3 pasos: API key, CLABE y webhook",
  );
});

test("peyPhaseSummary: sin onboarding no inventa faltantes de API key", () => {
  const readiness = codiReadiness(null);
  assert.deepEqual(readiness.missing, []);
  assert.equal(peyPhaseSummary(readiness.phase, readiness.missing), "Pey sin configurar");
});
