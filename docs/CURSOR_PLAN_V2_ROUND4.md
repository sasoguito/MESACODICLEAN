# MESA — Plan V2, Ronda 4 (cierre antes del congelamiento del 13 dic)

Misma mecánica de siempre: una rama por tarea desde `main`, chat nuevo en Plan Mode, `/verify`, PR con merge commit, y cada `*.test.ts` nuevo se agrega al script `test`.

Base verificada: `main` en `41f016c` (incluye R3-1 a R3-8 y el rewrite de Vercel `4d1f59b`).

## Qué quedó de la re-auditoría

| Hallazgo | Veredicto tras revisar el código | Tarea |
|---|---|---|
| H1 Escape no cierra la hoja de cobro | El código parece correcto (hay listener y función probada). Causa **sin confirmar**: puede ser que otro elemento detenga el evento antes de llegar a `document`, o un artefacto de la herramienta | **R4-1** (diagnosticar y blindar) |
| H2 Empleado sin permisos ve botones Entrada/Merma/Gasto inertes | **Confirmado.** R3-6 solo filtró el contenido; `<Segments>` sigue mostrando las 3 opciones fijas | **R4-2** |
| H3 Dueño Colaborativo no ve Inventario | **No es error.** Las pestañas por rol son fijas (el dueño Colaborativo no tiene Inventario) y el dueño registra entradas desde Productos. La prueba lo pedía mal | Sin tarea |
| H4 Sin texto de ayuda bajo "Disponible" | El interruptor está en la lista, no en Editar, y el texto de ayuda existe arriba de la lista. Desajuste de la especificación, no regresión | Opcional, en R4-3 |
| H5 "1 ventas", "1 productos" | Error real y trivial | **R4-3** |
| H6 Buzón con avisos duplicados | Sigue pendiente; causa por confirmar (cliente o backend) | **R4-4** |
| Registro con correo existente: "Eso ya existe o está en conflicto." | Mensaje poco útil | **R4-3** |
| S2 CoDi activo al entrar para el empleado | La app **ya lee** `profile.business.codi_ready`, pero el backend probablemente aún no lo devuelve (si lo devolviera `false`, la pestaña entraría desactivada) | Verificar B11 en el backend |
| "12" junto a cada producto | `stockOf()` suma las existencias de **todos** los puestos | **R4-3** (etiqueta) |

---

## R4-1 · Escape en la hoja de cobro: diagnosticar y blindar

**Archivos:** `src/features/sell/PaySheet.tsx`, `src/features/sell/paySheetKeys.ts` (+ test).

**Antes (2 minutos, a mano):** en Chrome real, abre un cobro, escribe un monto y presiona Escape. Si cierra, el reporte fue un artefacto de la herramienta y solo se aplica el paso 3; si no cierra, es un error real.

**Prompt:**
> En `PaySheet.tsx` (líneas ~67–79) el listener de Escape se registra en `document` en la fase de burbujeo. Una auditoría en web reportó que, con el campo "Efectivo recibido" enfocado y $500 escrito, Escape **no** cerraba la hoja, aunque las demás `Sheet` sí se cierran. Haz esto: (1) reproduce en un navegador real y, con un `console.debug` temporal, comprueba si el listener se dispara y cuál es `event.target`; (2) corrige de forma robusta: registra el listener con `{ capture: true }` para que corra antes de cualquier handler que detenga la propagación (por ejemplo del `TextInput` de react-native-web o de un `Modal`); (3) guarda `onBack` en un `useRef` para no volver a registrar el listener en cada render (`vender.tsx` pasa una función nueva en cada render); (4) ignora el evento si `event.isComposing`; (5) mantén `codi_pending → confirm_cancel`; (6) retira los logs. En la descripción del PR escribe si el problema **se reproducía o no** en Chrome real. Si no se reproduce, no cambies nada más que la fase de captura y la referencia estable.

**Cómo probar:** cobro con $500 escrito y Escape: cierra y el carrito queda intacto; con el monto sin enfocar, igual; con un QR CoDi pendiente, Escape pide confirmación y no cancela en silencio.
**Riesgo:** toca Vender. Corre las 4 pruebas críticas antes de mezclar.

---

## R4-2 · Inventario: ocultar segmentos sin permiso

**Archivos:** `src/app/(app)/inventario.tsx`, `src/logic/inventoryAccess.ts` (+ test).

**Prompt:**
> En `inventario.tsx` el componente `<Segments>` siempre recibe las tres opciones fijas (Entrada, Merma, Gasto), así que el empleado sin permisos ve botones que no hacen nada (el contenido sí se oculta con `allowedSegments`, pero los botones no). Corrígelo: (1) construye `options` solo con los segmentos de `allowedSegments(profile)`; (2) si `allowed.length === 0`, **no renderices** `<Segments>`: deja el `EmptyState` y el stock en solo lectura; (3) si solo hay un segmento permitido, mostrar el control igualmente solo si hay más de uno; (4) el segmento inicial es el primero permitido y, si el actual deja de estar permitido, se reasigna; (5) sin pestañas nuevas. Pruebas: función pura `segmentOptions(allowed)` y casos de dueño, empleado con todos los permisos, solo merma, solo entradas y ninguno.

---

## R4-3 · Pulido pequeño (una sola rama, commits separados)

**Prompt:**
> Cuatro ajustes pequeños, cada uno con su commit: (1) **Plurales:** crea `pluralize(n, singular, plural)` en `src/logic/text.ts` y úsalo en "Hoy: N venta(s)", en la barra del carrito ("Cobrar N producto(s)"), y en Supervisar; 0 y 2+ usan plural; pruebas. (2) **Registro con correo existente:** en `registro.tsx`, un 409 al crear la cuenta debe mostrar "Ese correo ya tiene una cuenta. Entra o usa otro correo." con un enlace a Entrar; no uses el texto genérico de conflicto. (3) **Stock en Productos:** el número junto a cada producto (`stockOf`) suma todos los puestos; muestra "N en total" y, con un solo puesto, solo N; agrega `accessibilityLabel` coherente. (4) **Mi Turno:** si el empleado no puede cerrar el día, agrega la línea "El día lo cierra el dueño en Ventas › Corte." Sin cambios de endpoints.

---

## R4-4 · Buzón sin duplicados

**Archivos:** pantalla del Buzón en `src/app/(app)/cuenta.tsx` (o donde se renderice), nuevo `src/logic/notificationsDedupe.ts` + test.

**Prompt:**
> El Buzón muestra avisos de stock duplicados ("Se acabaron Papas" ×2). Primero comprueba si el servidor ya devuelve duplicados o si la pantalla los repite (revisa la respuesta de `/notifications` y cómo se mezcla la lista). Si vienen del servidor, deduplica en el cliente con `dedupeNotifications(items)`: misma clave (`type`, producto o puesto, y mismo texto) dentro de una ventana de 5 minutos, conservando la más reciente. Si es la pantalla la que duplica, corrige la causa. Pruebas puras; reporta en el PR de dónde venía el duplicado.

---

## Backend (verificar, no desarrollar aquí)

- **B11 `codi_ready`:** abre `/auth/me` (o el endpoint de perfil) con DevTools y revisa si `business.codi_ready` llega y es `false` en una cuenta con Pey sin conectar. Si no llega, es lo que mantiene activa la pestaña CoDi del empleado.
- **B10 (zona horaria)** y **B9 (archivar productos):** siguen pendientes. Con B9 se podrá encender `PRODUCT_ARCHIVE_SUPPORTED`.

## Orden

1. **R4-2** (rápida, segura) y **R4-1** (antes confirma a mano si el Escape falla de verdad).
2. **R4-3**.
3. **R4-4** si queda tiempo.

Corre las 4 pruebas críticas después de R4-1 (toca Vender). **Congelamiento: 13 dic.**
