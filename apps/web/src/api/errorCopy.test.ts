import assert from "node:assert/strict";
import test from "node:test";

import { translateApiDetail } from "./errorCopy.ts";

test("COPY traduce códigos conocidos", () => {
  assert.equal(translateApiDetail("ERROR_DUENO_NO_VENDE", 403), "En modo Colaborativo el dueño supervisa y no vende.");
  assert.equal(translateApiDetail("INVALID_CREDENTIALS", 401), "Correo o contraseña incorrectos.");
  assert.equal(translateApiDetail("INVALID_CODE", 401), "Ese código de empleado no es válido.");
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
