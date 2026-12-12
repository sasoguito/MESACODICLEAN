import assert from "node:assert/strict";
import test from "node:test";

import {
  buildPeyGuideRows,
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

test("buildPeyGuideRows merges cuenta_pey and uses unique 1..5 badges", () => {
  const rows = buildPeyGuideRows({
    state: "en_progreso",
    steps: [
      { key: "cuenta_pey", title: "Cuenta Pey", status: "done" },
      { key: "api_key", title: "Pega tu API key", status: "current" },
      { key: "clabe", title: "CLABE", status: "pending" },
      { key: "webhook", title: "Webhook", status: "pending" },
      { key: "verificar", title: "Verifica", status: "pending" },
    ],
  });
  assert.equal(rows.length, 5);
  assert.deepEqual(
    rows.map((row) => row.panelStep + 1),
    [1, 2, 3, 4, 5],
  );
  assert.equal(rows[0]?.key, "api_key");
  assert.equal(rows[0]?.status, "current");
  assert.equal(rows[1]?.panelStep + 1, 2);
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
