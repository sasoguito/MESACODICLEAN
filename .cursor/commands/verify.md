Verifica el estado del repo antes de cerrar la tarea. Ejecuta en este orden y detente en el primer fallo, corrigiéndolo:

1. `cd apps/web && npx tsc --noEmit`
2. `cd apps/web && npx expo lint`
3. `node --experimental-strip-types apps/web/src/logic/selftest.ts`
4. `python3 -m pytest tests/test_ui_contract.py`
5. `git status` y confirma que no hay `.env`, `.db`, cachés ni secretos en el diff (`git diff --staged`).

Al final resume en 5 líneas: qué pasó, qué falló, qué archivos cambiaron.
