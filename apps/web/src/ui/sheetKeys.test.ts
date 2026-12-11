import assert from "node:assert/strict";
import test from "node:test";

import { sheetKeyAction } from "./sheetKeys.ts";

test("sheetKeyAction Escape cierra; Enter confirma salvo textarea", () => {
  assert.equal(sheetKeyAction("Escape", { hasPrimary: false }), "close");
  assert.equal(sheetKeyAction("Enter", { hasPrimary: true }), "primary");
  assert.equal(sheetKeyAction("Enter", { hasPrimary: false }), null);
  assert.equal(sheetKeyAction("Enter", { hasPrimary: true, targetTag: "TEXTAREA" }), null);
  assert.equal(sheetKeyAction("Enter", { hasPrimary: true, contentEditable: true }), null);
  assert.equal(sheetKeyAction("a", { hasPrimary: true }), null);
});
