import assert from "node:assert/strict";
import test from "node:test";

import { translateApiDetail } from "./errorCopy.ts";

test("COPY traduce códigos conocidos", () => {
  assert.equal(translateApiDetail("ERROR_DUENO_NO_VENDE", 403), "En modo Colaborativo el dueño supervisa y no vende.");
  assert.equal(translateApiDetail("INVALID_CREDENTIALS", 401), "Correo o contraseña incorrectos.");
  assert.equal(
    translateApiDetail("INVALID_CODE", 401),
    "Código no reconocido. Pídele al dueño tu código personal de empleado (ej. MESA-NOMBRE-1234).",
  );
});

test("COPY da mensaje accionable para código de empleado", () => {
  const actionable =
    "Código no reconocido. Pídele al dueño tu código personal de empleado (ej. MESA-NOMBRE-1234).";
  assert.equal(translateApiDetail("EMPLOYEE_NOT_FOUND", 404), actionable);
  assert.equal(translateApiDetail("CODIGO_INVALIDO", 401), actionable);
  assert.equal(translateApiDetail("EMPLOYEE_CODE_INVALID", 401), actionable);
});

test("códigos técnicos desconocidos no se muestran crudos", () => {
  const message = translateApiDetail("SOME_UNKNOWN_SERVER_CODE", 403);
  assert.equal(message.includes("SOME_UNKNOWN"), false);
  assert.equal(message, "No tienes permiso para esta acción.");
});

test("frases legibles del servidor se conservan", () => {
  assert.equal(translateApiDetail("La CLABE debe tener 18 dígitos.", 422), "La CLABE debe tener 18 dígitos.");
});

test("COPY traduce bloqueos al eliminar producto", () => {
  assert.equal(
    translateApiDetail("PRODUCT_HAS_SALES", 409),
    "Este producto tiene ventas. No se puede eliminar; márcalo agotado.",
  );
  assert.equal(
    translateApiDetail("PRODUCT_IN_USE", 409),
    "Este producto está en uso. No se puede eliminar; márcalo agotado.",
  );
  assert.equal(
    translateApiDetail("CANNOT_DELETE_PRODUCT", 409),
    "No se pudo eliminar el producto. Prueba marcarlo agotado.",
  );
});

test("COPY mapea códigos CoDi/Pey a mensajes claros", () => {
  assert.equal(
    translateApiDetail("PEY_NOT_CONFIGURED", 409),
    "Falta terminar la conexión con Pey en Cuenta.",
  );
  assert.equal(
    translateApiDetail("CODI_NOT_READY", 400),
    "Falta terminar la conexión con Pey en Cuenta.",
  );
  assert.equal(
    translateApiDetail("CODI_UNAVAILABLE", 403),
    "CoDi no está disponible por ahora. Cobra en efectivo o avisa al dueño.",
  );
  assert.equal(
    translateApiDetail("INTEGRATION_NOT_READY", 409),
    "Falta terminar la conexión con Pey en Cuenta.",
  );
  assert.equal(
    translateApiDetail("PEY_API_KEY_REQUERIDA", 409),
    "Falta configurar tu API key de Pey en Cuenta",
  );
  assert.equal(
    translateApiDetail("PEY_API_KEY_REQUIRED", 409),
    "Falta configurar tu API key de Pey en Cuenta",
  );
});
