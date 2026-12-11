import assert from "node:assert/strict";
import test from "node:test";

import { qrStringToDataUrl } from "./qrDataUrl.ts";

test("qrStringToDataUrl vacía → null", async () => {
  assert.equal(await qrStringToDataUrl(""), null);
  assert.equal(await qrStringToDataUrl("   "), null);
});

test("qrStringToDataUrl genera data URL PNG", async () => {
  const url = await qrStringToDataUrl("codi-test-payload");
  assert.ok(url);
  assert.match(url!, /^data:image\/png;base64,/);
});
