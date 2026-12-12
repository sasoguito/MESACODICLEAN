import assert from "node:assert/strict";
import test from "node:test";

import {
  CORTE_CASH_LABEL,
  CORTE_CODI_LABEL,
  CORTE_UNRECONCILED_LABEL,
  HOME_DAILY_SUMMARY_LABEL,
} from "./salesLabels.ts";

test("las etiquetas distinguen el resumen diario del efectivo de sesión y los importes CoDi de hoy", () => {
  assert.equal(HOME_DAILY_SUMMARY_LABEL, "Resumen del día (Hoy)");
  assert.equal(CORTE_CASH_LABEL, "Efectivo acumulado de sesión abierta");
  assert.equal(CORTE_CODI_LABEL, "CoDi de hoy (no se cuenta en caja)");
  assert.equal(CORTE_UNRECONCILED_LABEL, "Por conciliar de hoy");
  assert.doesNotMatch(CORTE_CODI_LABEL, /acumulad/i);
});
