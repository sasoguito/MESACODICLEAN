import assert from "node:assert/strict";
import test from "node:test";

import { avatarTone } from "./avatarTone.ts";

test("avatarTone es estable y de la paleta", () => {
  const a = avatarTone("Papa");
  const b = avatarTone("Papa");
  const c = avatarTone("Plátano");
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^#[0-9A-Fa-f]{6}$/);
});
