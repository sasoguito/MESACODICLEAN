import assert from "node:assert/strict";
import test from "node:test";

import { hasOwnerSession, ownerSessionOverwriteCopy } from "./employeeLoginGuard.ts";

test("hasOwnerSession solo con role owner", () => {
  assert.equal(hasOwnerSession(null), false);
  assert.equal(hasOwnerSession(undefined), false);
  assert.equal(hasOwnerSession({ user: { role: "employee" } }), false);
  assert.equal(hasOwnerSession({ user: { role: "owner" } }), true);
});

test("ownerSessionOverwriteCopy avisa cierre de dueño", () => {
  const copy = ownerSessionOverwriteCopy();
  assert.match(copy, /sesión de dueño/i);
  assert.match(copy, /empleado/i);
});
