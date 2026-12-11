# MESA — Plan V2, Ronda 3 (re-auditoría del commit bac3ee2)

Se suma a las rondas anteriores. Misma mecánica: una rama por tarea desde `main`, chat nuevo en Plan Mode, `/verify`, PR con merge commit, y cada `*.test.ts` nuevo se agrega al script `test`.

**Corte:** mañana 11 dic termina el trabajo funcional; el 13 se congela. Orden de las tareas más abajo.

## Causas encontradas en el código (verificadas en `main`)

| Hallazgo | Causa | Tarea |
|---|---|---|
| Alta de empleado solo conserva el 1.er carácter | `Sheet` (F20) registra su efecto con `[visible, onClose, onEnter]`. `onClose` cambia en cada render, así que en cada tecla el efecto se limpia y la limpieza devuelve el foco al botón que abrió la hoja. Afecta a **toda hoja con campos en web** | **R3-1** |
| Supervisar dice "Sin ventas hoy" con una venta | `index.tsx` pide `/sales` con `limit: 500`; el contrato permite máximo **200**. El API responde 422 y el `.catch(() => [])` lo convierte en lista vacía en silencio | **R3-2** |
| "Eliminar producto" sigue ahí y miente | F2b movió el botón al menú ⋯ en vez de quitarlo. `removeProduct` lo saca de la lista en memoria y dice "Producto eliminado", pero el servidor solo marca Agotado | **R3-3** |
| Empleado ve CoDi habilitado y recibe mensaje de inventario | (a) `chargeCodi` muestra el texto de inventario ante **cualquier** 409; (b) el empleado recibe 403 al consultar Pey y la app lo trata como "desconocido: dejar intentar" | **R3-4** + B11 |
| Se puede agregar más que el stock; "Quedan N" tarda | El stock solo se recarga al abrir, al cambiar de puesto o tras un 409. Tras una venta exitosa queda desactualizado | **R3-5** |
| Empleado sin permiso ve Merma y Entrada | `inventario.tsx` solo valida al enviar, los segmentos se muestran siempre | **R3-6** |
| Hoja de cobro sin salida | `PaySheet` no usa `Sheet`: no tiene Escape ni botón para volver | **R3-7** |
| Arranque sin marca y sin aviso | No hay `+html.tsx` (el navegador muestra página blanca antes de que cargue el JS); el aviso "Despertando" no se vio ni a los 90 s | **R3-8** |

Nota de seguimiento: R3-1 y R3-2 no estaban en el reporte de Muse como causas; son las dos más importantes de esta ronda, porque rompen formularios en web y la pantalla principal del dueño.

---

## R3-1 · Hojas que roban el foco (web)

**Archivos:** `src/ui/Sheet.tsx`, `src/ui/sheetKeys.ts` (+ test existente).

**Prompt:**
> En `Sheet.tsx` el `useEffect` de web depende de `[visible, onClose, onEnter]`. Como `onClose`/`onEnter` suelen ser funciones nuevas en cada render, el efecto se limpia y se vuelve a registrar con cada tecla; la limpieza ejecuta `opener.focus()`, y el foco salta del campo al botón que abrió la hoja. Síntoma: en "Alta de empleado" solo se conserva el primer carácter. Corrige así: (1) guarda `onClose` y `onEnter` en `useRef` actualizados en cada render y léelos desde el listener; (2) el efecto de teclado depende **solo de `visible`**; (3) devuelve el foco al elemento que abrió la hoja únicamente cuando `visible` pasa de verdadero a falso (no en cada limpieza intermedia); (4) guarda el `opener` solo al abrir. Revisa los demás usos de `Sheet` (empleados, editar perfil, productos, puestos, cuenta, cobro) para confirmar que ninguno depende del comportamiento anterior. Agrega una prueba pura de la lógica de "cuándo restaurar foco" (por ejemplo `shouldRestoreFocus(prevVisible, nextVisible)`) y agrégala a `test`.

**Cómo probar (en Chrome real, sin automatización):** escribe rápido y de corrido en Alta de empleado, Editar perfil y Nuevo producto: nunca pierdes el foco. Escape sigue cerrando; al cerrar, el foco vuelve al botón.
**Prioridad:** la primera. Afecta a todos los formularios en hoja en la versión web.

---

## R3-2 · Supervisar: ventas de hoy confiables

**Archivos:** `src/app/(app)/index.tsx`, `src/api/client.ts`, nuevo `src/logic/salesLimits.ts` + test.

**Prompt:**
> El contrato limita `GET /sales` a `limit ≤ 200`. En `index.tsx`, las consultas de ventas de hoy (`todaySales`) y del mes usan `limit: 500`, el API responde 422 y `.catch(() => [])` lo oculta, de modo que Supervisar muestra "Sin ventas hoy". Haz esto: (1) sustituye ambas por `mesa.salesPaged` (páginas de 200, tope de seguridad); (2) **elimina los `.catch(() => [])` que esconden errores** en este archivo: si falla una carga, el bloque correspondiente pasa al estado `error` con "Reintentar" (usa `blockState`); (3) crea `clampSalesLimit(n)` en `src/logic/salesLimits.ts` (máximo 200) y úsalo dentro de `mesa.sales` para que ninguna pantalla pueda exceder el contrato; (4) busca en todo `src` otros `limit:` mayores a 200 y repórtalos o corrígelos; (5) pruebas de `clampSalesLimit`.

**Cómo probar:** en una cuenta Colaborativo, un empleado hace una venta; Supervisar muestra esa venta y el total sin refrescar manualmente. Con la red apagada, muestra error con "Reintentar", nunca "Sin ventas hoy".

---

## R3-3 · Eliminar producto: decir la verdad (otra vez, y esta vez quitarlo)

**Archivos:** `src/app/(app)/productos.tsx`, nuevo `src/logic/capabilities.ts`.

**Prompt:**
> Hecho verificado: `DELETE /products/{id}` en el contrato se llama "Deactivate Product"; el servidor solo marca el producto como Agotado y `GET /products` lo sigue devolviendo. La tarea F2b pedía **quitar** el botón "Eliminar producto", no moverlo al menú ⋯. Corrígelo: (1) crea `src/logic/capabilities.ts` con `export const PRODUCT_ARCHIVE_SUPPORTED = false;` y un comentario que diga que pasa a `true` cuando el backend archive productos (B9); (2) con el flag en `false`, **no muestres** "Eliminar" en el menú ⋯, ni la hoja de confirmación; conserva `deleteProduct` en el cliente; (3) cambia el texto de ayuda de la línea ~382 por: "Si ya no lo vendes, ponlo en Agotado: no aparece en Vender."; (4) cuando el flag sea `true`, la eliminación debe **volver a pedir la lista al servidor** y comprobar que el producto ya no está; si sigue, mostrar "No se pudo quitar el producto" en vez de "Producto eliminado"; nunca quitarlo solo de memoria. (5) Prueba pura `productRemoved(listAfter, id)`.

**Cómo probar:** el menú ⋯ solo ofrece Editar y Cancelar; el interruptor Disponible/Agotado persiste al recargar.

---

## R3-4 · CoDi para el empleado: mensaje y bloqueo honestos

**Archivos:** `src/app/(app)/vender.tsx`, `src/features/sell/PaySheet.tsx`, `src/api/types.ts`, `src/logic/codiReadiness.ts` (+ test), `src/api/errorCopy.ts`.

**Prompt:**
> Dos errores: (a) en `chargeCodi` (vender.tsx ~367) un 409 muestra "Revisa el inventario de los productos del carrito", aunque la causa sea que Pey no está conectado; (b) el empleado recibe 403 en `onboarding()` y `PaySheet` lo trata como "desconocido" y deja intentar. Corrige: (1) separa los mensajes: ante un 409 al **crear una venta en efectivo** se mantiene el texto de inventario; ante un fallo al **crear un cobro CoDi** muestra "CoDi no está disponible por ahora. Cobra en efectivo o avisa al dueño." para el empleado y "Falta terminar la conexión con Pey en Cuenta." para el dueño; (2) captura en desarrollo el `detail` crudo (ya hay `console.warn`) y mapea en `COPY` los códigos reales que veas; (3) después de **un** fallo de CoDi, marca CoDi como no disponible en `PaySheet` para ese empleado durante 5 minutos (con el mismo texto) para no insistir; (4) añade a `types.ts` el campo opcional `codi_ready?: boolean` en el objeto `business` del perfil: si el backend lo manda (B11), `PaySheet` lo usa como fuente primaria para empleado y dueño y no hace falta consultar `onboarding`; (5) pruebas puras: función que decide el mensaje según `{ rol, tipoDeCobro, status, code }` y la que decide la disponibilidad de CoDi.

**Cómo probar:** con Pey sin conectar, el empleado ve el mensaje de CoDi (nunca el de inventario); el efectivo funciona siempre.

---

## R3-5 · Inventario siempre al día en Vender

**Archivos:** `src/app/(app)/vender.tsx`, nuevo `src/logic/stockMath.ts` + test.

**Prompt:**
> El stock se recarga al abrir, al cambiar de puesto y tras un 409, pero **no** después de una venta exitosa ni al volver a la pantalla, por eso se puede agregar más piezas que las reales y "Quedan N" tarda. Corrige: (1) tras una venta pagada (efectivo, CoDi pagado o encolada offline) descuenta localmente las cantidades con `applySaleToStock(stockMap, lines)` (función pura) y además llama `loadStock(stallId)`; (2) recarga el stock al enfocar la pantalla y al volver la app a primer plano; (3) mantén las reglas: sin red o con datos de más de 2 minutos no bloquees, solo avisa; (4) muestra "Quedan N" cuando N ≤ 5 y con texto de al menos 14 px. Pruebas puras de `applySaleToStock` (no baja de 0, productos sin stock conocido no cambian). **No toques** la clave de idempotencia ni la cola offline.

**Cómo probar:** producto con stock 3: cobra 2; la tarjeta dice "Quedan 1" sin refrescar y no deja agregar la 2.ª. Corre las 4 pruebas críticas.

---

## R3-6 · Inventario por permisos

**Archivos:** `src/app/(app)/inventario.tsx`, nuevo `src/logic/inventoryAccess.ts` + test.

**Prompt:**
> Los segmentos Entrada, Merma y Gasto aparecen siempre y el permiso solo se valida al enviar. Crea `allowedSegments(profile)` que devuelva solo los permitidos: el dueño, los tres; el empleado, Entrada solo si `can_log_merchandise`, y Merma y Gasto solo si `can_log_waste_expense`. El segmento inicial es el primero permitido. Si no hay ninguno, muestra un `EmptyState` "Tu cuenta no tiene permisos de inventario. Pídele al dueño que te los active." y deja visible el stock en solo lectura. Mantén las validaciones al enviar como segunda defensa. No agregues pestañas. Pruebas de `allowedSegments` para dueño y para las combinaciones de permisos.

---

## R3-7 · Hoja de cobro con salida

**Archivos:** `src/features/sell/PaySheet.tsx`, `src/features/sell/CodiSheet.tsx`.

**Prompt:**
> `PaySheet` no tiene Escape ni botón para volver. Agrega: (1) botón secundario visible "Volver al carrito" que cierra la hoja **sin vaciar el carrito** ni cambiar la clave de idempotencia; (2) en web, Escape hace lo mismo cuando se está eligiendo el método o capturando el efectivo; (3) con un cobro CoDi **pendiente**, Escape no debe cancelar el cobro en silencio: usa el botón "Cancelar" existente con su confirmación. Reutiliza `Sheet` si es posible. No modifiques el reductor ni la clave de idempotencia. Pruebas puras de la acción por tecla según el estado del cobro.

**Cómo probar:** abrir cobro, Escape, el carrito sigue igual; abrir cobro CoDi con QR, Escape no lo borra.

---

## R3-8 · Arranque con marca y aviso real

**Archivos:** nuevo `src/app/+html.tsx`, `src/ui/BootScreen.tsx` (localizar dónde está hoy), `src/logic/bootStrategy.ts`.

**Prompt:**
> (1) Crea `src/app/+html.tsx` (raíz HTML de Expo Router web) con un splash en HTML y CSS en línea, que se vea **antes** de que cargue el JavaScript: fondo `#FFFFFF`, texto "MESA" centrado y un indicador sencillo; que desaparezca solo cuando React monte. (2) Localiza en el código dónde se muestra "Despertando el servidor" y por qué no apareció ni a los 90 s (revisa temporizadores y condiciones de montaje; puede estar en un componente que se desmonta o con una condición que nunca se cumple). Corrígelo: a los 4 s "Despertando el servidor, puede tardar unos segundos"; a los 25 s botón "Reintentar". (3) `BootScreen` debe llevar la marca "MESA". (4) Función pura `bootMessage(elapsedMs)` con pruebas. Después corre `npx expo export -p web` y confirma que el `index.html` generado incluye el splash.

---

## R3-9 · Pulido chico (después de R3-1 a R3-8)

Cada ítem es una tarea breve y separada:
- **Supervisar:** recargar al enfocar la pantalla y mostrar "Última venta: hace X min · $90" (evidencia: dice "hoy no hay ventas" cuando sí hubo).
- **Guía inicial:** con catálogo demo cargado, marcar "Registrar primer producto" como hecho.
- **Zonas táctiles:** botones ⋯ y −/+ del carrito de al menos 44 × 44 px (idealmente 48), texto de stock de 14 px o más.
- **Cargas vacías falsas:** "Aún no hay puestos" y "Sin puesto" no deben aparecer mientras se cargan (usar `Skeleton`).
- **Buzón:** quitar duplicados por producto y puesto en el cliente mientras el backend no lo resuelve.

**Se mueven a después de la entrega** (tocan Vender o el cobro y no corrigen errores): selector rápido de cantidad (S1), línea "Pagas con $500, tu cambio es $185" (S6), confirmar mermas grandes.

---

## Backend (para `BACKEND_SPEC_V2.md`)

- **B11 · `codi_ready` visible para todos los roles.** En el perfil (`GET /auth/me` o equivalente), dentro de `business`, agregar `codi_ready: boolean` (API key, CLABE y secreto del webhook completos). El empleado no necesita ver credenciales, solo saber si puede cobrar con CoDi. Prueba: empleado con Pey sin conectar recibe `false`.
- **B10 (hecho):** zona horaria del negocio en `reports/summary` y llegadas (mezclado en MESA #21).
- **B9 (pendiente):** archivar productos de verdad.

## Orden recomendado

1. **R3-1** (foco en hojas) y **R3-2** (Supervisar): son las dos que rompen lo que un juez toca primero.
2. **R3-3** (eliminar), **R3-4** (CoDi empleado), **R3-6** (permisos inventario), **R3-7** (salida del cobro).
3. **R3-5** (stock) y **R3-8** (arranque).
4. **R3-9**, si queda tiempo.

Después de cada PR que toque Vender o el cobro (R3-4, R3-5, R3-7), corre las 4 pruebas críticas completas: venta de $315 con cambio de $185, QR que no reaparece, red apagada y roles.

## Re-auditoría corta

Cuando estén mezcladas R3-1 a R3-8, una pasada breve de Muse **enfocada solo en esto**, en una cuenta nueva (no reutilices las QA anteriores): escribir de corrido en cada formulario de hoja (empleado, perfil, producto, puesto) en Chrome real; Supervisar con una venta de empleado; CoDi de empleado con Pey sin conectar; stock después de cada venta; inventario por permisos; Escape en el cobro; arranque en ventana privada.
