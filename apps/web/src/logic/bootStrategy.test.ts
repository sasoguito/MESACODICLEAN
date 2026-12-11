import assert from "node:assert/strict";
import test from "node:test";

import {
  BOOT_RETRY_AFTER_MS,
  BOOT_WAKING_AFTER_MS,
  bootMessage,
  bootShowRetry,
} from "./bootStrategy.ts";

test("bootMessage: antes de 4 s carga, después despierta servidor", () => {
  assert.equal(bootMessage(0), "Cargando MESA…");
  assert.equal(bootMessage(BOOT_WAKING_AFTER_MS - 1), "Cargando MESA…");
  assert.equal(
    bootMessage(BOOT_WAKING_AFTER_MS),
    "Despertando el servidor, puede tardar unos segundos",
  );
  assert.equal(
    bootMessage(90_000),
    "Despertando el servidor, puede tardar unos segundos",
  );
});

test("bootShowRetry: a los 25 s", () => {
  assert.equal(bootShowRetry(0), false);
  assert.equal(bootShowRetry(BOOT_RETRY_AFTER_MS - 1), false);
  assert.equal(bootShowRetry(BOOT_RETRY_AFTER_MS), true);
  assert.equal(bootShowRetry(90_000), true);
});
