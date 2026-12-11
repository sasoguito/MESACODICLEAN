import assert from "node:assert/strict";
import test from "node:test";

import { validateStallForm } from "./stallForm.ts";

test("validateStallForm exige nombre y evita duplicados activos", () => {
  assert.equal(validateStallForm({ name: "  ", activeNames: [] }).ok, false);
  assert.deepEqual(validateStallForm({ name: "Centro", address: "  Calle 1  ", activeNames: [] }), {
    ok: true,
    name: "Centro",
    address: "Calle 1",
  });
  const dup = validateStallForm({ name: "centro", activeNames: ["Centro", "Norte"] });
  assert.equal(dup.ok, false);
  if (!dup.ok) assert.match(dup.error, /activo/i);
});
