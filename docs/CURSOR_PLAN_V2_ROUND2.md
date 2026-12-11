# MESA — Plan V2, Ronda 2 (resultado de la auditoría de Tier 1)

Se suma a `CURSOR_PLAN_V2.md` y `CURSOR_PLAN_V2_ADDENDUM.md`. Misma mecánica de siempre: una rama por tarea desde `main`, chat nuevo en Plan Mode, `/verify`, PR con merge commit, y cada `*.test.ts` nuevo se agrega al script `test` de `package.json`.

**Estado real de `main` (verificado):** están P0, F1, F2 (versión original con botón Eliminar), F3, F4, F5, F6 y F7. **No están** F2b, F16, F17 ni F19+ (esta ronda). Por eso varias "fallas" del reporte son tareas pendientes y no regresiones.

## Mapa de hallazgos → tarea

| Hallazgo | Qué es en realidad | Tarea |
|---|---|---|
| H-01 / H-02 Eliminar producto sigue en Editar; sin ayuda en Disponible | F2b aún no se hizo | **F2b** (addendum) |
| H-03 Catálogo demo sin confirmación | F17 aún no se hizo | **F17** (addendum) |
| F16 página en blanco, sin aviso "Despertando" | F16 aún no se hizo | **F16** (addendum) |
| H-04 CoDi no genera QR | Pey **no está conectado** en la cuenta (sin API key, CLABE ni webhook). Es configuración, más una app que deja intentar cobrar sin avisar | **F22** + configurar Pey (tú) |
| H-05 / S-01 Venta falla con 409 genérico por stock | Vender no consulta inventario; el mensaje no dice qué pasó | **F21** |
| H-06 / S-03 "Hoy" cambia a medianoche UTC | `reports/summary` y la llegada usan el día del servidor (el negocio sí tiene `America/Mexico_City`) | **F23** (frontend) + **B10** (backend) |
| H-07 Cerrar sesión "no responde" | Muy probable falso positivo de la herramienta: la app usa `window.confirm`, que un navegador automatizado suele rechazar solo. Aun así debe ser una hoja propia | **F20** |
| H-08 / S-08 "$0 / sin cortes" mientras carga | Falta estado de carga en Supervisar | **F19** |
| F3 / F5 / F18 "No probado" | Faltan datos de prueba: no hay UI para crear un 2.º puesto | **F24** + cuentas QA |
| H-09 avisos duplicados, S-10 25 toques, S-12 confirmar merma | Baja prioridad | Después de la entrega |

---

## V2-F19 · Supervisar sin falso "$0"

**Archivos:** `src/app/(app)/index.tsx`.

**Prompt:**
> En `index.tsx`, la tarjeta de ventas y la sección de cortes muestran "$0.00 / 0 ventas / Aún no hay cortes" mientras los datos cargan o si la carga falla. Agrega un estado explícito por bloque: `loading` (usa `Skeleton`), `error` (usa `ErrorState` con "Reintentar") y `empty` (solo cuando la respuesta llegó y de verdad está vacía). Un valor numérico nunca se pinta hasta tener respuesta. Mantén el pull-to-refresh. No cambies endpoints. Pruebas: función pura `blockState({ loading, error, data })` con sus casos, agregada a `test`.

**Cómo probar:** con Fast 3G nunca se ve "$0.00" antes de los datos; con red apagada se ve el error con "Reintentar".

---

## V2-F20 · Cerrar sesión con hoja propia (y Escape)

**Archivos:** `src/app/(app)/cuenta.tsx`, `src/ui/Sheet.tsx`.

**Prompt:**
> `confirmSignOut` en `cuenta.tsx` usa `window.confirm` en web y `Alert.alert` en nativo. En navegadores automatizados y en algunos contextos `window.confirm` se rechaza solo, así que el botón parece muerto. Reemplázalo por una `Sheet` propia en todas las plataformas: título "Cerrar sesión", texto "Saldrás de MESA en este dispositivo.", botones "Cancelar" y "Cerrar sesión" (tono de peligro). Bloquea doble toque. Además, en web, haz que `Sheet` se cierre con la tecla **Escape** (y devuelva el foco al botón que la abrió) y que el botón principal pueda activarse con Enter. Revisa que ninguna otra pantalla use `window.confirm` o `Alert.alert` para confirmar acciones; si las hay, lista cuáles y migra solo las de dinero o sesión. Pruebas: función pura del estado de la hoja si aplica.

**Cómo probar:** en Chrome normal y en una ventana automatizada, Cerrar sesión abre la hoja y sale. Escape cierra la hoja de cobro.

---

## V2-F21 · Inventario visible en Vender

**Archivos:** `src/features/sell/ProductGrid.tsx`, `src/features/sell/useSaleFlow.ts`, `src/features/sell/saleFlowReducer.ts` (+ test), `src/app/(app)/vender.tsx`, `src/api/errorCopy.ts`.

**Prompt:**
> Una venta de $315 falló 3 veces con el aviso genérico "Eso ya existe o está en conflicto" porque había poco inventario, y el empleado no podía saberlo. Hoy Vender no consulta stock (`mesa.stock(stallId)` existe). Haz esto, con cuidado de no romper el flujo de cobro: (1) Al abrir Vender y al volver a enfocarla, carga `mesa.stock(stallId)` y guarda `stockByProduct`. (2) En cada mosaico muestra "Quedan N" cuando N ≤ 5 y marca "Sin inventario" cuando N = 0 (bloquea agregar). (3) En el carrito, no dejes pasar de N: al intentarlo, `Toast` "Solo quedan N de {producto}". (4) **Sin conexión o con datos viejos (más de 2 min)** no bloquees: solo avisa "Inventario sin actualizar", porque el servidor decide. (5) Si el servidor rechaza una venta con 409, el mensaje debe ser útil: "No se pudo cobrar. Revisa el inventario de los productos del carrito." y recarga el stock. **Captura en una variable de desarrollo el `detail` crudo del 409** y pégalo en la descripción del PR, para mapear el código real en `errorCopy` (hoy se ve el genérico, lo que indica que el código que manda el servidor no está en `COPY`). (6) Mantén intactos: clave de idempotencia por carrito, cola offline y CoDi. Pruebas puras: función `capQuantity(qty, stock, stale)` y el reductor al agregar sobre el límite; agrégalas a `test`.

**Cómo probar:** producto con stock 2: no deja pasar de 2; con red apagada, deja y avisa; confirma que una venta normal de $315 sigue cobrándose y que el cambio es $185.
**Riesgo:** toca Vender. Corre las 4 pruebas críticas completas antes de mezclar.

---

## V2-F22 · CoDi: avisar antes de cobrar si Pey no está listo

**Archivos:** `src/features/sell/PaySheet.tsx`, `src/features/sell/CodiSheet.tsx`, `src/features/sell/useSaleFlow.ts`, nuevo `src/logic/codiReadiness.ts` + test, `src/api/errorCopy.ts`.

**Prompt:**
> El cobro CoDi falló sin QR porque la cuenta no tiene Pey conectado (sin API key, CLABE ni webhook) y el mensaje fue genérico. Implementa: (1) `codiReadiness(onboarding)` en `src/logic/codiReadiness.ts` que, a partir de `mesa.onboarding()`, devuelva `{ ready: boolean, missing: string[] }` con textos en español ("Falta la CLABE", "Falta el secreto del webhook", "Falta la API key"). (2) En `PaySheet`, consulta el estado al abrirla (con caché corta de 60 s). Si `ready` es falso, la opción CoDi se muestra **desactivada** con la explicación y, para el dueño, un enlace "Conectar Pey" a `/pey`; para el empleado: "El dueño aún no conectó CoDi." Si la consulta devuelve 403 (el empleado puede no tener acceso), no bloquees: deja intentar. Si falla por red, deja intentar. (3) Si aun así el servidor rechaza crear el cobro CoDi, muestra "CoDi no está listo. Pide al dueño terminar la conexión con Pey en Cuenta." usando los códigos de `COPY` que ya existen (`PEY_NOT_CONFIGURED`, `CLABE_REQUIRED`, `WEBHOOK_SECRET_REQUIRED`) y, si el código real del servidor es otro, **captura el `detail` crudo** y agrégalo a `COPY`. (4) El efectivo debe seguir funcionando siempre. Pruebas puras de `codiReadiness`.

**Cómo probar:** con Pey sin conectar, CoDi aparece desactivado con el motivo y el efectivo funciona; con Pey conectado, se genera el QR.

---

## V2-F23 · Hora de México en llegadas y en "hoy" de Supervisar

**Archivos:** `src/app/(app)/mi-turno.tsx`, `src/api/client.ts`, `src/api/types.ts`, `src/app/(app)/index.tsx`, `src/logic/salesPeriod.ts`, nuevo `src/logic/dayLabel.ts` + test.

**Prompt:**
> El servidor calcula "hoy" y la fecha de la llegada con el día UTC (a las 18:12 de México, ya es el día siguiente) aunque el negocio tiene `timezone = America/Mexico_City`. Mientras el backend lo corrige (B10), protege la app: (1) En `mi-turno.tsx`, `mesa.checkIn(workDate)` y `mesa.respondAttendance(response, workDate)` deben recibir **siempre** `work_date = mxYmd()` (el contrato ya admite `work_date`). Si ya existe una llegada de ese `work_date`, el servidor responde y la app lo muestra sin duplicar. (2) Muestra las fechas como "jue 10 dic" con una función `formatDayLabel(ymd)`; nunca el formato `2026-12-11` crudo. (3) Agrega `start`, `end` y `timezone` a `ReportSummaryOut` en `types.ts` (el contrato ya los devuelve). (4) En Supervisar, antes de pintar "Ventas de hoy", compara `report.start`/`report.end` con los límites del día de México (`dayBoundsIso(mxYmd())`). Si **no coinciden**, calcula ventas del día, efectivo y CoDi desde `GET /sales` con `date_from`/`date_to` de México (ya lo hace Ventas) y muestra la utilidad como "—" con la nota "Se actualiza al cambiar el día del servidor". Si coinciden, usa el reporte como hoy. (5) Pruebas: `formatDayLabel`, la comparación de límites, y un caso a las 23:30 de México (que en UTC ya es el día siguiente).

**Cómo probar:** después de las 18:00 de México, Supervisar muestra las ventas del día correcto y Mi Turno fecha la llegada con el día de México.
**Riesgo:** no mezclar fuentes sin avisar; la nota explica por qué la utilidad se oculta en esa franja.

---

## V2-F24 · Agregar puesto (para poder usar y probar F3)

**Archivos:** `src/app/(app)/cuenta.tsx` ("Mis puestos"), `src/api/client.ts` (`createStall` ya existe), nuevo `src/logic/stallForm.ts` + test.

**Prompt:**
> No hay forma de crear un segundo puesto en la app, así que F3 no se puede usar ni probar. En "Mis puestos" agrega "Agregar puesto" que abra una `Sheet` con nombre (obligatorio) y dirección (opcional). Usa `mesa.createStall` y relee la lista para confirmar. Valida nombre no vacío y no repetido entre puestos activos. `Toast` "Puesto agregado". Solo el dueño lo ve. Pruebas de `stallForm`.

---

## B10 · Backend: zona horaria del negocio (para `BACKEND_SPEC_V2.md`)

- `GET /reports/summary` con `period=today|yesterday|week` debe calcularse con `business.timezone` (el cliente ya lo manda como `America/Mexico_City`), y devolver `start`, `end`, `timezone` coherentes. Aceptar además `date_from`/`date_to` explícitos.
- `POST /attendance/check-in` y `respond`: si no llega `work_date`, usar la fecha **local del negocio**, no UTC.
- Lo mismo para apertura de día, cortes y reportes diarios (`/reports/daily`).
- Pruebas: reloj fijo a las 00:12 UTC con zona México debe dar "hoy" = día anterior en UTC; cambio de día exactamente a las 00:00 locales.

---

## Cuentas de prueba (antes de la re-auditoría)

Crea **dos** negocios nuevos y no uses "Papas Fritas":

1. **MESA QA-A** (modo Solo, sin empleados): para probar F5 hacia Colaborativo, Vender como dueño, F24 y F3 con 2 puestos.
2. **MESA QA-B** (Colaborativo): dos empleados, uno **con** y otro **sin** permiso de merma, y uno sin permiso de entradas.

Cada una con "Cargar catálogo demo" al inicio (cuando el negocio no tiene productos).

## Orden recomendado

1. **F2b, F17, F16** (ya especificadas): lo primero que verá un juez. ~3–4 h entre las tres.
2. **F20** (cerrar sesión) y **F19** (Supervisar sin $0): chicas y seguras.
3. **F22** (CoDi avisa) y **F23** (hora de México): son las que más tocan el criterio de CoDi.
4. **F24** (agregar puesto).
5. **F21** (inventario en Vender) al final, porque toca Vender; si el tiempo aprieta, se mueve a después de la entrega y se deja solo el mensaje claro de F22/F21 (5).
6. **B10** cuando el backend pueda; F23 deja la app protegida mientras tanto.

## Re-auditoría (solo lo que cambió)

Cuando estén mezcladas, pide a Muse una auditoría corta con las cuentas QA, enfocada en: F2b, F16, F17, F19, F20, F21, F22, F23, F24 y las pruebas de F3 y F5 que quedaron "No probado". Fija el commit y la URL antes de empezar.
