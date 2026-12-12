import assert from "node:assert/strict";
import test from "node:test";

import {
  peyStepFromOnboarding,
  peyUiStepForKey,
} from "./peyWizardSteps.ts";

test("peyUiStepForKey maps server keys without off-by-one", () => {
  assert.equal(peyUiStepForKey("cuenta_pey"), 0);
  assert.equal(peyUiStepForKey("api_key"), 0);
  assert.equal(peyUiStepForKey("clabe"), 1);
  assert.equal(peyUiStepForKey("webhook"), 2);
  assert.equal(peyUiStepForKey("verificar"), 3);
  assert.equal(peyUiStepForKey("verificar", true), 4);
  // Display badges / header: API key = paso 1, CLABE = paso 2
  assert.equal(peyUiStepForKey("api_key") + 1, 1);
  assert.equal(peyUiStepForKey("clabe") + 1, 2);
});

test("peyStepFromOnboarding uses current key not array index", () => {
  const steps = [
    { key: "cuenta_pey", status: "done" },
    { key: "api_key", status: "current" },
    { key: "clabe", status: "pending" },
    { key: "webhook", status: "pending" },
    { key: "verificar", status: "pending" },
  ];
  assert.equal(peyStepFromOnboarding({ state: "en_progreso", steps }), 0);

  steps[1]!.status = "done";
  steps[2]!.status = "current";
  assert.equal(peyStepFromOnboarding({ state: "en_progreso", steps }), 1);

  assert.equal(
    peyStepFromOnboarding({ state: "vinculado", steps: [], verification_intent: {} }),
    4,
  );
});
