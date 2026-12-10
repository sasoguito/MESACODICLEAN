# /verify

Corre la verificación local de MESA antes de marcar una tarea como lista.

1. En `apps/web`:
   - `npx tsc --noEmit`
   - `npm run lint` (o `npx expo lint`)
2. En la raíz:
   - `python3 -m pytest tests/ -q` (omite live smoke salvo `MESA_LIVE=1`)
   - Si hay `node --test` / vitest en el repo, córrelo también.
3. Resume en 5–10 líneas:
   - qué pasó / qué falló
   - archivos tocados fuera de la lista de la tarea (si hubo)
   - riesgo residual para la demo (auth, CoDi, offline)
4. No abras PR ni hagas push salvo que la tarea lo pida. Sugiere el mensaje de commit `T#: …`.
