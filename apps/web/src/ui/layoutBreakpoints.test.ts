import assert from "node:assert/strict";
import test from "node:test";

import { size, space } from "./theme.ts";

/** Contratos de layout para teléfono estrecho (360×640) y web 480. */
test("breakpoints y targets táctiles", () => {
  const phoneWidth = 360;
  const webMax = 480;
  const horizontalPad = space[16] * 2;
  assert.ok(phoneWidth - horizontalPad >= 280, "contenido útil en 360");
  assert.ok(webMax >= phoneWidth);
  assert.ok(size.controlHeight >= 44);
  assert.ok(size.iconButton >= 44);
  assert.ok(size.cobrarHeight >= 44);
  assert.ok(size.tabBar >= 48);
});
