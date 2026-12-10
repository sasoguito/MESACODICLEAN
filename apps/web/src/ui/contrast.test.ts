import assert from "node:assert/strict";
import test from "node:test";

import { contrastRatio } from "./contrast.ts";
import { color } from "./theme.ts";

test("contraste AA texto sobre fondo", () => {
  assert.ok(contrastRatio(color.ink, color.bg) >= 4.5);
  assert.ok(contrastRatio(color.muted, color.bg) >= 4.5);
  assert.ok(contrastRatio(color.danger, color.bg) >= 4.5);
  assert.ok(contrastRatio(color.warn, color.bg) >= 4.5);
  assert.ok(contrastRatio(color.bg, color.ink) >= 4.5);
  // Texto blanco sobre CoDi en botones grandes (≥3:1 AA large).
  assert.ok(contrastRatio(color.bg, color.codi) >= 3);
  assert.ok(contrastRatio(color.ok, color.okSoft) >= 4.5);
  assert.ok(contrastRatio(color.ok, color.bg) >= 4.5);
});
