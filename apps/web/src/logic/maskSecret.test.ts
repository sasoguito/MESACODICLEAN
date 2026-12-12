import assert from "node:assert/strict";
import test from "node:test";

import { maskEmployeeCode, maskWebhookUrl } from "./maskSecret.ts";

test("maskWebhookUrl conserva esquema, host y prefijo /webhooks/pey/", () => {
  assert.equal(
    maskWebhookUrl("https://api.mesa.mx/webhooks/pey/abc123secret"),
    "https://api.mesa.mx/webhooks/pey/••••••",
  );
  assert.equal(
    maskWebhookUrl("https://mesa-api.onrender.com/api/v1/webhooks/pey/tokensecreto"),
    "https://mesa-api.onrender.com/api/v1/webhooks/pey/••••••",
  );
});

test("maskWebhookUrl con URL inválida cae a máscara segura", () => {
  assert.equal(maskWebhookUrl("not-a-url"), "••••••");
  assert.equal(maskWebhookUrl("prefix/webhooks/pey/secret"), "prefix/webhooks/pey/••••••");
});

test("maskEmployeeCode oculta el último segmento", () => {
  assert.equal(maskEmployeeCode("MESA-NOMBRE-1234"), "MESA-NOMBRE-••••");
  assert.equal(maskEmployeeCode("MESA-AB"), "MESA-••••");
  assert.equal(maskEmployeeCode(""), "");
});
