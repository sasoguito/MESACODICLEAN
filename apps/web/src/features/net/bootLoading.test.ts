import assert from "node:assert/strict";
import test from "node:test";

import { bootMessage } from "./bootMessage.ts";

test("bootMessage prioriza fuentes y despertar del servidor", () => {
  assert.equal(bootMessage(false, false), "Cargando MESA…");
  assert.equal(bootMessage(true, false), "Cargando MESA…");
  assert.equal(bootMessage(true, true), "Despertando el servidor, puede tardar unos segundos");
  assert.equal(bootMessage(false, true), "Abriendo tu sesión…");
});
