import assert from "node:assert/strict";
import test from "node:test";

import { color, radius, shadow, space, type as typography } from "./theme.ts";

test("color tokens", () => {
  assert.equal(color.ink, "#0F1115");
  assert.equal(color.bg, "#FFFFFF");
  assert.equal(color.surface, "#F4F5F7");
  assert.equal(color.muted, "#555C6A");
  assert.equal(color.codi, "#E86200");
  assert.equal(color.ok, "#0C7A3A");
  assert.equal(color.danger, "#D92D20");
});

test("type + space + radius", () => {
  assert.equal(typography.display.fontSize, 40);
  assert.equal(typography.title.fontSize, 26);
  assert.equal(typography.h2.fontSize, 20);
  assert.deepEqual(typography.money.fontVariant, ["tabular-nums"]);
  assert.equal(space[16], 16);
  assert.equal(radius.control, 12);
  assert.equal(radius.sheet, 24);
  assert.equal(radius.pill, 999);
  assert.ok(shadow.sheet);
});
