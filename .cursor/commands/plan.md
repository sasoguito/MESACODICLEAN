Antes de editar código, haz un plan corto en Plan Mode:

1. Resume la tarea en 1–2 frases.
2. Lista los archivos que tocarás (rutas concretas bajo `apps/web/` o `docs/`).
3. Marca riesgo: ¿toca Vender / cobro / idempotencia / offline? Si sí, recuerda la Regla de Oro y las 4 pruebas críticas (`mesa.mdc`).
4. Di si harás función pura nueva en `src/logic/` (entonces `*.test.ts` + script `test`).
5. Espera confirmación implícita del flujo de trabajo y **recién entonces** edita.

No inventes endpoints: contrasta con `contracts/mesa-openapi.json`.
