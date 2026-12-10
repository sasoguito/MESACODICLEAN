# Baseline (Fase 0)

- Commit tagueado: `baseline` → `4d40d5c` (main al arrancar `fix/hackaton`)
- Fecha máquina (UTC): 2026-12-10; zona usuario: America/Mexico_City

## `npx tsc --noEmit` (apps/web)

Exit code **0**. Sin errores de TypeScript en la línea base.

## `npx expo lint` (tras instalar eslint + eslint-config-expo)

Configurado automáticamente (`eslint.config.js`). Resultado inicial: **3 errors, 2 warnings** (no se corrigieron en F0):

1. `fiados.tsx` — `Date.now` en `useState` inicial (`react-hooks/purity`)
2. `ventas.tsx` — igual, `Date.now` en `useState` inicial
3. `mi-turno.tsx` — `useCallback` deps vs React Compiler (`preserve-manual-memoization`)
4. Warnings: `View` sin usar en `mi-turno.tsx` y `login.tsx`

## Notas

- El kit `.cursor/` y `docs/` se creó en el repo (no había carpeta kit adjunta al chat).
- `.cursorrules` se eliminó; el contenido vive en `.cursor/rules/mesa-core.mdc`.
