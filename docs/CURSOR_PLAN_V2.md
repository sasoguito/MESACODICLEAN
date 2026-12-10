# MESA — Plan V2 para Cursor (mejoras de lógica, paso a paso)

Repo del frontend: `sasoguito/MESACODICLEAN`, carpeta `apps/web`. Este plan **no toca el backend** (vive en otro repo). Lo que necesita backend está en `docs/BACKEND_SPEC_V2.md`; aquí solo se planea el lado de la app y se marca qué tareas esperan al backend.

Fechas: hoy 10 dic. Entrega del hackatón: 15 dic 23:59 (CDMX). **Congelar funcionalidad el 13 dic.** Todo lo que no esté mezclado y probado el 13 se queda para después.

---

## Cómo trabajar cada tarea (siempre igual)

1. `git checkout main && git pull && git checkout -b feat/v2-<id>-<nombre>`
2. Chat **nuevo** de Cursor, **Plan Mode**. Pega el bloque **Prompt** de la tarea.
3. Revisa el plan que propone: que solo toque los archivos de la lista. Si propone archivos extra, pide justificación.
4. Deja que implemente. Corre `/verify` (typecheck + lint + tests).
5. Prueba a mano lo indicado en **Cómo probar**.
6. Commit `V2-<id>: <resumen>` y PR a `main`. Espera CI verde. **Merge commit** (no squash).
7. Siguiente tarea desde `main` actualizado. Nunca dos tareas en la misma rama.

**Reglas que aplican a todo (ya están en `.cursor/rules`, repítelas si el agente las olvida):**
- Dinero en centavos; textos en español claro, sin códigos técnicos.
- Todo `Pressable` con `accessibilityRole` y `accessibilityLabel`; zonas táctiles ≥ 48 px.
- Pantallas con datos: skeleton, estado vacío, error con "Reintentar".
- Colores y espacios solo desde `src/ui/theme.ts`.
- **El script `test` de `package.json` lista los archivos de prueba uno por uno**: cada archivo `*.test.ts` nuevo se agrega a esa lista o CI no lo corre.
- No agregues dependencias sin decirlo. No botones muertos: lo que el API aún no soporta **no se muestra**.

---

## P0 — Preparación (15 min)

1. `git checkout main && git pull`; `git tag pre-v2 && git push origin pre-v2` (punto de retorno).
2. `cd apps/web && npm ci && npm run typecheck && npm run lint && npm test` en verde antes de empezar.
3. Crea `.cursor/rules/mesa-contract-first.mdc`:
   ```
   ---
   description: Contrato primero. Aplicar al tocar src/api/**
   globs: apps/web/src/api/**
   alwaysApply: false
   ---
   - Antes de llamar un endpoint, confírmalo en contracts/mesa-openapi.json (método, ruta, campos requeridos).
   - Si no existe, NO lo inventes: detente y dímelo.
   - Cada método nuevo del cliente va en src/api/client.ts con su tipo en src/api/types.ts.
   - Mutaciones: confirmar con GET después (patrón postThenGet / patch-then-get).
   ```
4. Confirma qué soporta hoy el API (ya verificado):
   - **Sí existe:** `DELETE /products/{id}`, `PATCH /stalls/{id}` (`is_active`), `PATCH /businesses/me` (`name`, `owner_name`, `owner_phone`, `backup_phone`, `photo_url`), `GET /sales` (`date_from`, `date_to`, `limit`, `offset`), `GET /reports/summary`, `GET /cash-cuts`, `GET /employees`.
   - **No existe:** editar o dar de baja empleados, cambiar contraseña/correo, recuperar contraseña, horarios, cierre automático, fiado ligado a venta.

---

# TIER 1 — Solo frontend (hacer hoy y mañana)

## V2-F1 · Ver contraseña y confirmarla

**Objetivo:** poder ver lo que escribes en la contraseña (login y registro) y confirmar al crear cuenta.
**Archivos:** `src/ui/ui.tsx` (extender `Field`), nuevo `src/ui/PasswordField.tsx`, `src/ui/index.ts`, `src/app/login.tsx`, `src/app/registro.tsx`, nuevo `src/logic/passwordRules.ts` + `passwordRules.test.ts`, `package.json` (script `test`).

**Prompt:**
> Lee `src/ui/ui.tsx` (`Field`), `src/app/login.tsx` y `src/app/registro.tsx`. Tarea: (1) Extiende `Field` con una prop opcional `right?: ReactNode` que renderice un accesorio a la derecha dentro del campo, sin cambiar el aspecto de los usos actuales. (2) Crea `PasswordField` que use `Field` con `secureTextEntry={!visible}` y un `IconButton` de ojo / ojo tachado (Ionicons, ya instalado) con `accessibilityLabel` "Mostrar contraseña" / "Ocultar contraseña" y `accessibilityState={{ selected: visible }}`. Cuando está visible: `autoCapitalize="none"`, `autoCorrect={false}`. Se oculta sola al desmontar. Conserva `textContentType`/`autoComplete`. (3) Úsalo en login. (4) En registro usa `PasswordField` para "Contraseña" y agrega "Confirmar contraseña". (5) Crea `src/logic/passwordRules.ts` con `validateNewPassword(password, confirm)` que devuelva `{ ok, error? }` con mensajes en español (mínimo de caracteres según `OwnerRegisterRequest.password` en `contracts/mesa-openapi.json`; si el contrato no define mínimo usa 8; las dos deben coincidir). Registro no envía si no pasa. (6) Pruebas unitarias en `passwordRules.test.ts` y agrégalas al script `test`. No cambies endpoints ni el flujo de sesión.

**Cómo probar:** en login escribe una contraseña, toca el ojo, verifica el texto; en registro, contraseñas distintas bloquean el envío con mensaje claro. Con lector de pantalla el botón se anuncia.
**Hecho cuando:** `/verify` en verde y las 4 pantallas (login, registro, y su estado de error) se ven bien a 360 px.

---

## V2-F2 · Eliminar productos

**Archivos:** `src/api/client.ts`, `src/api/errorCopy.ts` (+ test), `src/app/(app)/productos.tsx`.

**Prompt:**
> Lee `src/app/(app)/productos.tsx` y `src/api/client.ts`. El contrato tiene `DELETE /api/v1/products/{product_id}` pero el cliente no lo usa. Haz esto: (1) Agrega `deleteProduct(id)` al cliente; verifica cómo `api()` maneja respuestas vacías (204) y corrígelo si falla al parsear JSON. (2) En la hoja de edición de producto agrega al final un botón de texto de peligro "Eliminar producto". (3) Al tocarlo abre una `Sheet` de confirmación: "¿Eliminar {nombre}? Las ventas anteriores se conservan. No se puede deshacer." con "Cancelar" y "Eliminar" (tono de peligro; usa el tono existente de `ActionButton` o agrégalo en `ui.tsx` si no existe). (4) Si sale bien: quita el producto de la lista, háptico de éxito y `Toast` "Producto eliminado". (5) Si el servidor responde error (por ejemplo, el producto tiene ventas o inventario), muestra el mensaje en español usando `errorCopy` (agrega los códigos que veas en las respuestas reales) y ofrece "Marcar agotado" como alternativa usando `markSoldOut`. (6) Bloquea doble toque mientras se procesa. Escribe una prueba de `errorCopy` para los códigos nuevos y agrégala a `test`.

**Cómo probar:** elimina un producto sin ventas y uno con ventas; anota en el PR **qué responde el backend en cada caso** (código y mensaje).
**Riesgo:** si el backend borra de verdad un producto con ventas y rompe reportes, detén la tarea y avisa: hay que pedirle al backend baja lógica.

---

## V2-F3 · Desactivar y reactivar puestos

**Archivos:** `src/api/client.ts` (`updateStall`), nuevo `src/logic/stallRules.ts` + test, `src/app/(app)/cuenta.tsx` (sección "Mis puestos"), `src/api/errorCopy.ts`.

**Prompt:**
> Lee `cuenta.tsx` y cómo se usan `mesa.stalls()` y `is_active` (hoy solo se filtran). Implementa: (1) `updateStall(id, { is_active })` con `PATCH /api/v1/stalls/{id}` y relectura (GET) para confirmar. (2) `src/logic/stallRules.ts` con `canDeactivateStall({ stall, stalls, openSessions, employees })` que devuelva `{ ok: true, warnings: string[] } | { ok: false, reason: string }`. Bloquea si es el **último puesto activo** o si tiene un **día abierto** (usa `mesa.sessions(stallId)`). Advierte (no bloquea) si hay empleados activos con `default_stall_id` igual a ese puesto. (3) En `cuenta.tsx`, sección "Mis puestos": lista con nombre, `Pill` Activo/Inactivo y un `Switch` (reutiliza el patrón del interruptor "Disponible" de `productos.tsx`). Al desactivar, `Sheet` de confirmación con las advertencias; reactivar no pide confirmación. Los puestos inactivos se muestran atenuados al final y **solo en esta sección** (el resto de la app ya los oculta). (4) Pruebas unitarias de `canDeactivateStall` (último activo, día abierto, empleados asignados, caso feliz) y agrégalas a `test`.

**Cómo probar:** con un solo puesto no deja desactivar; con dos, sí; con día abierto, bloquea; reactivar devuelve el puesto a Vender/Inventario.

---

## V2-F4 · Cuenta: editar nombre, teléfono y foto

**Archivos:** `src/app/(app)/cuenta.tsx`, nuevo `src/features/account/EditProfileSheet.tsx`, nuevo `src/logic/profileRules.ts` + test, `src/auth/*` (refrescar perfil y caché), `src/logic/image.ts` (reutilizar).

**Prompt:**
> Lee `cuenta.tsx`, `src/auth/session.tsx`, `src/logic/image.ts` y `BusinessUpdateRequest` en `contracts/mesa-openapi.json`. Implementa un botón "Editar perfil" que abra `EditProfileSheet` con: nombre del negocio (`name`), tu nombre (`owner_name`), teléfono (`owner_phone`, 10 dígitos), teléfono de respaldo opcional (`backup_phone`) y foto (galería o cámara con `expo-image-picker` + la compresión que ya existe en `logic/image.ts`, respetando su límite). Envía **solo los campos que cambiaron** con `mesa.updateBusiness`. Al guardar: actualiza el perfil en la sesión **sin** volver a pedir login, refresca el perfil guardado sin `photo_url` (regla de la caché) y muestra `Toast` "Perfil actualizado". `profileRules.ts` valida teléfono (solo dígitos, 10) y nombres no vacíos, con pruebas. **No agregues campos de correo ni contraseña**: el API aún no los soporta (se hará en V2-F10).

**Cómo probar:** cambia nombre y foto, cierra y abre la app (debe conservar); intenta teléfono de 9 dígitos (debe bloquear); modo avión al guardar → mensaje de red claro.

---

## V2-F5 · Cambio Solo ↔ Colaborativo con validación

**Archivos:** nuevo `src/logic/modeRules.ts` + test, `src/app/(app)/cuenta.tsx`.

**Prompt:**
> En `cuenta.tsx`, `saveMode` cambia el modo sin validar. Crea `canChangeMode({ current, next, employees, hasOwnOpenSession })` en `src/logic/modeRules.ts`. Reglas: pasar a **Solo** se bloquea si hay empleados con estado activo (muestra cuántos y un botón "Ir a Empleados"); pasar a **Colaborativo** pide confirmación explicando que el dueño deja de vender y avisa si el dueño tiene un día abierto. Antes de guardar, consulta `mesa.employees()`. Si falla la consulta, **no permitas el cambio** y muestra "Reintentar". Cierra con pruebas unitarias de todos los casos y agrégalas a `test`. Deja un comentario `TODO(backend)` indicando que la regla también debe validarse en el servidor.

**Cómo probar:** con un empleado activo, Colaborativo → Solo debe bloquear.

---

## V2-F6 · Gráficas de ventas

**Archivos:** nuevo `src/ui/BarChart.tsx`, nuevo `src/logic/salesAnalytics.ts` + test, `src/app/(app)/ventas.tsx` (segmento "reportes"), `src/app/(app)/index.tsx` (tarjeta en Inicio/Supervisar), `src/api/client.ts` si falta un `sales(params)`.

**Prompt:**
> Quiero gráficas simples y legibles para el dueño, **sin agregar librerías**. (1) `BarChart` en `src/ui/BarChart.tsx` hecho con `View`s: props `data: { label: string; value: number; highlight?: boolean }[]`, `format?: (n) => string`, `height?`. Barras proporcionales (mínimo 2 px si el valor es > 0), barra destacada en el color de marca, etiquetas debajo, valor sobre la barra más alta, y un `accessibilityLabel` en el contenedor que resuma ("Mejor día: sábado, $1,250"). Estados vacío y cargando con `EmptyState` y `Skeleton`. (2) `salesAnalytics.ts` con funciones **puras**: `byWeekday(sales, timezone)`, `byHour(sales, timezone)`, `byStall(sales)`, `bestDay(...)`. Usa la zona horaria del negocio (`business.timezone`) y reutiliza los helpers de fecha de `logic/salesPeriod.ts`; no uses `new Date().getDay()` directo (es la zona del teléfono). Excluye ventas anuladas. (3) Carga con `GET /sales` usando `date_from`/`date_to`, paginando con `limit`/`offset` hasta agotar (tope de seguridad de 2 000 ventas). Selector de periodo 7 / 30 días. (4) En el segmento "reportes" de `ventas.tsx` muestra: ventas por día de la semana, ventas por hora, ventas por puesto y "Top productos" (de `/reports/summary`). En Inicio/Supervisar, una tarjeta "Tu mejor día" con una mini gráfica de 7 días. (5) Pruebas de `salesAnalytics` con casos de borde de zona horaria (una venta a las 23:30 locales que en UTC cae al día siguiente), semana sin ventas y ventas anuladas.

**Cómo probar:** con `seed-demo` o ventas de prueba; verifica que un sábado vendido se vea en "Sáb"; compara el total de la gráfica con el de `/reports/summary`.
**Riesgo:** negocios con miles de ventas → lento. El tope de 2 000 evita bloqueos; si hace falta, se pide al backend un endpoint de serie diaria (ver `BACKEND_SPEC_V2.md`, B8).

---

## V2-F7 · Cortes de caja por semana en Supervisar

**Archivos:** nuevo `src/logic/cutsByWeek.ts` + test, `src/app/(app)/index.tsx` (modo colaborativo) y/o `ventas.tsx` (segmento "corte").

**Prompt:**
> Usa `mesa.cashCuts()` (puede recibir `stallId`) para armar la vista de supervisión del dueño. Crea `groupCutsByWeek(cuts, timezone)` (semana de lunes a domingo) que devuelva, por semana: lista de cortes, suma de `difference_cents`, conteo de cortes que cuadran, que faltan y que sobran, y días sin corte (compara con los días con ventas del mismo rango). UI: lista de semanas colapsables; cada corte muestra fecha, puesto, esperado vs. contado, diferencia con `Pill` (verde "Cuadra", rojo "Falta $X", amarillo "Sobra $X") y el motivo (`reason`). Resumen arriba: "Esta semana: faltan $X en total". Incluye estado vacío "Aún no hay cortes". **No agregues botón "Marcar revisado"**: el API aún no lo soporta (se hará con V2 backend B6). Pruebas de `groupCutsByWeek` con cortes en domingo/lunes y en la zona horaria del negocio.

---

# TIER 2 — Esperan al backend

> **Puerta G0 (antes de cada tarea):** cuando tu backend publique los endpoints de `BACKEND_SPEC_V2.md`, (1) actualiza `contracts/mesa-openapi.json` desde su `/openapi.json` real, (2) revisa `git diff` del contrato, (3) corre `python3 -m pytest tests/test_ui_contract.py`, (4) actualiza `src/api/types.ts`. Solo entonces empieza la tarea. Si el endpoint aún no está en el contrato, **no empieces**.

## V2-F9 · Empleados: editar, cambiar puesto, permisos y dar de baja
Depende de B1.
**Prompt:**
> Lee `empleados.tsx` (374 líneas; divídela en `src/features/employees/` si lo ves necesario: `EmployeeCard`, `EmployeeForm`, `DeactivateSheet`). Con `PATCH /employees/{id}` implementa edición de nombre, apodo, teléfono, foto, puesto asignado (selector de puestos activos) y permisos (vender, mermas, entradas, de confianza) usando los `Switch` existentes. Envía solo campos modificados. Agrega "Dar de baja" (confirmación: "{apodo} ya no podrá entrar; su historial se conserva") y una pestaña/filtro "Dados de baja" con "Reactivar". Muestra el código del empleado y "Nuevo código". Si el servidor responde que tiene un día abierto, muestra el motivo y no permitas la baja. Pruebas para el diff de campos y el mapeo de errores.

## V2-F10 · Cuenta: cambiar contraseña y correo
Depende de B2.
**Prompt:**
> En `cuenta.tsx` agrega "Seguridad": cambiar contraseña (actual, nueva, confirmar con `PasswordField` y `validateNewPassword`) y cambiar correo (pide contraseña actual). Tras cambiar contraseña, conserva la sesión actual y avisa "Cerramos tus otras sesiones". Errores en español (contraseña actual incorrecta, correo en uso). Pruebas de validación.

## V2-F11 · "Olvidé mi contraseña"
Depende de B7 (se hace después de la entrega salvo que el backend ya tenga correo).
**Prompt:**
> En `login.tsx` agrega el enlace "¿Olvidaste tu contraseña?" que abre `src/app/recuperar.tsx` (pide correo → mensaje neutro "Si el correo existe, te enviamos instrucciones" sin revelar si existe → pantalla para pegar el código y poner nueva contraseña). Limita reenvío en la UI (cuenta regresiva de 60 s).

## V2-F12 · Fiado ligado a la venta
Depende de B3. **No implementes nada de fiado ligado a venta antes de B3**: hacerlo ahora produce faltantes falsos en el corte.
**Prompt:**
> En `PaySheet` agrega una tercera opción de pago "Fiado" que pida nombre del cliente y fecha de pago y envíe la venta con `payment_method: "credit"`. `SaleDone` muestra "Fiado a {cliente}". En Ventas, las ventas a crédito llevan `Pill` "Fiado"; al cobrar un fiado (desde Fiados) pide el método (efectivo o CoDi). El corte de caja **no** debe esperar efectivo por ventas a crédito: confirma con el backend y verifica con una prueba de extremo a extremo (venta a crédito, corte que cuadra). Actualiza los flujos de Maestro.

---

# TIER 3 — Después de la entrega

- **F13 Horarios y días por empleado** (B6): editor de turnos (día, entrada, salida, puesto), vista semanal, estado "En turno / Fuera de turno" para el empleado, mensaje claro si intenta vender fuera de horario.
- **F14 Cierre automático y bandeja de cortes pendientes** (B6): "Cortes por contar" para empleado y dueño, captura del efectivo contado, y botón "Marcar revisado" con nota en Supervisar.
- **F15 Notificaciones** de corte pendiente y faltantes, usando `/notifications`.

---

## Calendario

| Día | Tareas |
|---|---|
| Jue 10 | P0, F1, F2, F3 |
| Vie 11 | F4, F5, F6 (y revisión de PRs) |
| Sáb 12 | F7; G0 + F9/F10 solo si el backend ya los publicó. **Corre las 4 pruebas críticas y el cobro de $0.01 en la URL de Netlify** |
| Dom 13 | **Congelar.** Solo bugs. Video y textos de entrega |
| Lun 14–Mar 15 | Margen, entrega antes de las 18:00 del 15 |

## Pruebas de regresión (después de cada merge a `main`)

1. `npm run typecheck && npm run lint && npm test`.
2. `npx expo export -p web` sin errores.
3. En la URL pública: login → vender en efectivo → cobro CoDi de $0.01 (si tocaste Vender, sesión o API) → modo avión y reabrir la app.
4. Si algo falla: `git revert -m 1 <merge>` del último PR, o vuelve a la etiqueta `pre-v2`.

## Plantilla de PR

```
## Qué cambia
## Archivos tocados
## Cómo probé (pasos y capturas)
## Respuesta real del backend (si aplica)
## Riesgos / pendientes
- [ ] typecheck, lint y test en verde
- [ ] Sin botones muertos ni texto técnico
- [ ] Nuevos *.test.ts agregados al script test
```
