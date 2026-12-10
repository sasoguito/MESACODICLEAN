# MESA — Plan de trabajo (9–15 dic 2026)

Cómo usar: **un chat nuevo de Cursor por tarea**, en Plan Mode, pega el Prompt de la tarea, revisa el plan y recién entonces implementa. Al terminar corre `/verify` y haz un commit (`T1: ...`). No mezcles tareas.

Ritmo: Fase 0–1 hoy/mañana (congelar funcionalidad el **12**). Fase 2–3 el 11–12. Fase 4 (diseño) en paralelo en Vender/Cobro hasta el 13. Fase 5 el 13–14. Entrega el 14; el 15 es margen.

## Fase 0 — Preparación

Rama `fix/hackaton`, tag `baseline`, kit `.cursor/` + `docs/`, `.gitignore`, `npm ci` + `tsc`, ESLint via `expo lint`.

## Fase 1 — Críticos

- **T1** Sesión offline / no cerrar por `RED`
- **T2** Máquina de estados del cobro (`useSaleFlow`)
- **T3** `draftKey` de idempotencia por borrador
- **T4** CoDi con polling, expiración y salida

## Fase 2 — Altos

- **T5** Cola offline confiable + Pendientes
- **T6** Fotos livianas
- **T7** Timeout / warm-up Render
- **T8** WhatsApp Opción A honesta (sin Token Meta)

## Fase 3 — Medios

- **T9** Empleados (con o sin PATCH)
- **T10** Pruebas de comportamiento + CI
- **T11** Maestro E2E

## Fase 4 — Diseño

Tokens (`theme.ts`), tabs, Vender (pantalla del video), Inicio, Productos, Empleados, Ventas/corte, Cuenta/asistentes, Acceso, calidad transversal.

## Fase 5 — Demo y entrega

Cuenta demo, $0.01 real, un build, README, video ≤3 min, congelar despliegue.

Los prompts detallados de cada tarea viven en el mensaje original del plan; no los mezcles en un solo chat.
