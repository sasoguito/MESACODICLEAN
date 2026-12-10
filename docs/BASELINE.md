# Baseline (Fase 0)

- Commit tagueado: `baseline` → `4d40d5c` (main al arrancar `fix/hackaton`)
- Kit oficial: `mesa-cursor-kit.zip` aplicado sobre la rama (reemplaza el kit provisional)

## `npx tsc --noEmit` (apps/web)

Exit code **0**.

## `npx expo lint`

Configurado (`eslint.config.js` + `eslint` + `eslint-config-expo`). Baseline: **3 errors, 2 warnings** (no corregidos en F0):

1. `fiados.tsx` — `Date.now` en `useState` (`react-hooks/purity`)
2. `ventas.tsx` — igual
3. `mi-turno.tsx` — deps de `useCallback` vs React Compiler
4. Warnings: `View` sin usar en `mi-turno.tsx` y `login.tsx`

## Kit

- `.cursor/rules/mesa-core.mdc`, `mesa-ui.mdc`, `mesa-money-offline.mdc`
- `.cursor/commands/verify.md`
- `docs/CURSOR_PLAN.md`
