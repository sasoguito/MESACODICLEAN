# MESA — Especificación de backend V2

Documento para quien trabaje en el repo del API (FastAPI). Contiene los cambios que el frontend necesita y que **no existen hoy** en `contracts/mesa-openapi.json`. Todo debe publicarse en `/openapi.json` real; el frontend actualiza su contrato desde ahí.

Convenciones del API actual que se mantienen: rutas `/api/v1/...`, errores `{ code, message }`, dinero en centavos, `business_id` siempre del token, `idempotency_key` donde haya dinero, zona horaria del negocio en `business.timezone`.

Prioridad: **B1, B2, B3, B4, B5** antes del 13 dic si se puede; **B6, B7, B8** después.

---

## B1 · Editar y dar de baja empleados

**Hoy:** solo `GET/POST /employees`, `GET /employees/{id}`, `POST /employees/{id}/regenerate-code`.

**Agregar**
- `PATCH /api/v1/employees/{employee_id}` — solo dueño. Todos los campos opcionales: `full_name`, `nickname`, `phone`, `backup_phone`, `address`, `emergency_contact`, `photo_url`, `whatsapp_number`, `default_stall_id` (debe pertenecer al mismo negocio y estar activo), `can_sell`, `can_log_waste_expense`, `can_log_merchandise`, `is_trusted`. Devuelve `EmployeeOut`.
- `POST /api/v1/employees/{employee_id}/deactivate` y `POST .../reactivate` (o un campo `status` con valores `active | inactive` en el PATCH; elige uno y documéntalo).
- `GET /api/v1/employees?status=active|inactive|all` (por defecto `active`).

**Reglas**
- **Baja lógica, nunca borrado.** Conserva ventas, cortes y asistencias ligadas.
- Al dar de baja: invalidar su código de acceso, revocar refresh tokens y sesiones, y que `POST /auth/employee/login` falle con un código claro (`EMPLOYEE_INACTIVE`).
- Si el empleado tiene un día abierto (`day-sessions` abiertas por él), responder `409 EMPLOYEE_HAS_OPEN_SESSION` salvo que se pase `force=true` (en ese caso, queda el día abierto asignado al dueño).
- Reactivar genera un código nuevo.
- Validar teléfono (10 dígitos) y unicidad de apodo dentro del negocio.
- Registrar quién y cuándo hizo el cambio (auditoría mínima: `updated_by_user_id`).

**Pruebas:** aislamiento entre negocios (otro negocio recibe 404), empleado no puede editarse a sí mismo los permisos, baja con día abierto, login tras baja, reactivación.

---

## B2 · Cuenta: cambiar contraseña y datos de acceso

**Hoy:** no hay forma de cambiar contraseña, correo ni teléfono de acceso del usuario.

**Agregar**
- `POST /api/v1/auth/change-password` `{ current_password, new_password }`. Verifica la actual, aplica la misma política que el registro, revoca los demás refresh tokens y conserva el actual. Límite de intentos (por usuario e IP).
- `PATCH /api/v1/auth/me` `{ email?, current_password }`. Cambiar correo exige contraseña actual y que no exista otro usuario con ese correo (`409 EMAIL_IN_USE`). (Verificación por correo: B7.)
- El nombre, teléfono y foto del dueño **ya** se editan con `PATCH /businesses/me`; no duplicar.

**Pruebas:** contraseña actual incorrecta, política de contraseña, revocación de sesiones, correo duplicado, rate limit.

---

## B3 · Fiado ligado a la venta (lógica de dinero)

**Problema actual:** `SaleCreateRequest` no tiene método de pago y `CreditCreateRequest` no tiene `sale_id`. Una venta anotada como efectivo más un fiado aparte produce un **faltante falso** en el corte (se espera efectivo que nunca entró) y duplica ingresos en reportes.

**Agregar**
- `SaleCreateRequest.payment_method`: `cash | codi | credit` (default `cash` para compatibilidad).
- Con `payment_method = "credit"`: campo obligatorio `credit: { customer_name, due_date, note? }`. Crea la venta (descuenta inventario) y un `Credit` con `sale_id`, en una sola transacción. `amount_received_cents` = 0, sin cambio.
- `CreditOut.sale_id` (nullable por compatibilidad con fiados manuales ya existentes).
- `POST /credits/{id}/pay` acepta `{ payment_method: "cash" | "codi", idempotency_key }` y registra el ingreso en el **día abierto** del puesto (entra al corte de ese día). Si el cobro es CoDi, sigue el flujo de `payment_intents` (estado, webhook, conciliación).
- Corte de caja: `expected_cash_cents` **no incluye** ventas a crédito; cobros de fiados en efectivo sí, el día en que se cobran.
- Reportes: bloque `credit` (otorgado, cobrado, pendiente, vencido) en `/reports/summary`. Utilidad se reconoce al vender, no al cobrar (documenta la decisión en un ADR).
- Ventas sin conexión (`/sales/sync`) deben soportar `payment_method` y `credit`.

**Pruebas:** venta a crédito no mueve el efectivo esperado; cobrar el fiado en efectivo sí; doble cobro del mismo fiado con la misma clave no duplica; anulación de venta a crédito cancela el fiado.

---

## B4 · Validar el cambio de modo

`PATCH /businesses/me` con `mode`:
- `colaborativo → solo`: `409 MODE_HAS_EMPLOYEES` si hay empleados activos.
- `solo → colaborativo`: permitido; si el dueño tiene un día abierto propio, `409 MODE_OWNER_HAS_OPEN_SESSION` salvo `force=true`.
Valores válidos de `mode` como enum en el contrato (`solo | colaborativo`).

---

## B5 · Reglas al desactivar puestos

`PATCH /stalls/{id}` con `is_active=false`:
- `409 STALL_LAST_ACTIVE` si es el último puesto activo.
- `409 STALL_HAS_OPEN_SESSION` si tiene un día abierto.
- Si hay empleados con `default_stall_id` en ese puesto: permitir, y poner su `default_stall_id` en `null` devolviendo en la respuesta `affected_employees: [id]`.
- `DELETE /stalls/{id}` debe comportarse como baja lógica (o retirarse del contrato para evitar borrados accidentales).

---

## B6 · Horarios, turnos y cierre automático (después de la entrega)

**Modelo**
- `employee_shifts`: `id`, `business_id`, `employee_id`, `stall_id`, `weekday` (0 = lunes … 6), `start_time`, `end_time` (hora local del negocio; admitir turnos que cruzan medianoche), `valid_from`, `valid_to`, `is_active`.
- Endpoints: `GET /employees/{id}/shifts`, `PUT /employees/{id}/shifts` (reemplaza el calendario semanal), `GET /shifts/today`.
- Estado del empleado: `on_shift | off_shift | no_schedule`.

**Activación por horario**
- El servidor valida en `POST /sales`, `/day-sessions` e inventario: fuera de turno → `403 OUTSIDE_SHIFT` con la hora del próximo turno. Tolerancia configurable (por defecto 15 min antes, 30 después). Empleados `is_trusted` y el dueño pueden saltarse la regla con registro de auditoría. Considerar suplencias (`attendance/cover` ya existe).
- Ventas sin conexión: se aceptan si `client_created_at` cae dentro del turno, aunque se sincronicen después.

**Cierre automático**
- Un proceso programado (Render Cron Job o APScheduler) cada 5 minutos: para cada día abierto cuyo turno terminó + margen, cierra el día con `status = closed_auto` y crea un **corte pendiente de conteo** (`cash_cut.status = pending_count`) con `expected_cash/codi/card`. **No inventa el efectivo contado.**
- Después, empleado o dueño captura `counted_cash_cents` con `POST /cash-cuts/{id}/count`; se calcula `difference_cents`. Estados: `pending_count → counted → reviewed`.
- Los cortes pendientes se **acumulan** sin límite hasta que el dueño los revise.
- Cobros CoDi o ventas que lleguen después del cierre quedan como `por_conciliar` y se suman al siguiente día abierto o al corte en revisión; nunca se pierden.
- Notificaciones (`/notifications`) al empleado y al dueño: "Corte pendiente de conteo", "Faltante detectado".

**Revisión del dueño**
- `GET /cash-cuts?status=pending_count|counted|reviewed&from=&to=&stall_id=`
- `POST /cash-cuts/{id}/review` `{ note? }` (solo dueño) y `POST /cash-cuts/review-batch` `{ ids, note? }` para revisar una semana de golpe.

**Pruebas:** zona horaria y turnos que cruzan medianoche, cierre con ventas pendientes de CoDi, idempotencia del cron (ejecutarlo dos veces no duplica cortes), venta offline posterior al cierre, empleado dado de baja con día abierto.

---

## B7 · Recuperación de contraseña (después de la entrega)

- `POST /auth/forgot-password` `{ email }` → siempre `202` con mensaje neutro (no revelar si existe). Genera token de un solo uso, caduca en 30 min, guarda solo su hash.
- `POST /auth/reset-password` `{ token, new_password }` → revoca todas las sesiones.
- Envío por un proveedor de correo (Resend, SES, etc.) con credenciales en variables de entorno.
- Límite de intentos por correo e IP. Sin secretos ni tokens completos en logs.
- Empleados: no usan correo; el dueño genera código nuevo (`regenerate-code`, ya existe).
- Verificación de correo al cambiarlo (B2) usa este mismo mecanismo.

---

## B8 · Serie diaria para gráficas (opcional)

`GET /api/v1/reports/series?from=YYYY-MM-DD&to=YYYY-MM-DD&stall_id=&group=day|weekday|hour`
Devuelve `[{ key, total_cents, sales_count, cash_cents, codi_cents, card_cents }]` en la zona horaria del negocio. Evita que la app descargue miles de ventas para graficar.

---

## B11 · `codi_ready` visible para todos los roles

En el perfil (`GET /auth/me` o el payload de login), dentro de `business`, agregar `codi_ready: boolean` (API key, CLABE y secreto del webhook completos). El empleado no ve credenciales: solo sabe si puede cobrar con CoDi. Dueño y empleado reciben el mismo booleano.

**Prueba:** empleado con Pey sin conectar recibe `false`; con Pey listo, `true`.

---

## B10 · Zona horaria del negocio (día civil)

**Problema:** en Render el reloj del servidor es UTC. A las 18:12 de México ya es el día siguiente en UTC, así que "hoy", la llegada y el reporte diario se desfasaban aunque `business.timezone = America/Mexico_City`.

**Corregir en el repo del API (`sasoguito/MESA`)**
- `GET /api/v1/reports/summary?period=today|yesterday|week|month` calcula la ventana con el día civil de `business.timezone` y responde `start` / `end` en UTC **con offset** (`Z` / `+00:00`) más `timezone`.
- Aceptar además `date_from` y `date_to` (`YYYY-MM-DD`, inclusive, en la zona del negocio); juntos marcan `period=custom`.
- `POST /attendance/check-in` y `POST /attendance/respond`: si no llega `work_date`, usar `local_day(business.timezone)`, nunca `date.today()` del servidor.
- `POST /reports/daily` sin `report_date` y el nombre del CSV de exportación: misma regla.
- Apertura de día y cortes siguen anclados a la sesión (`day_sessions` / `cash_cuts`); no inventan fecha UTC aparte.

**Pruebas**
- Reloj fijo a `00:12 UTC` con zona México → "hoy" = día anterior en UTC; `work_date` de check-in/respond = ese día.
- Cambio de día exactamente a las `00:00` locales (06:00 UTC sin DST).

---

## Calidad (aplica a todo)

- Migraciones Alembic reversibles; sin cambios destructivos.
- Cada endpoint nuevo: prueba de aislamiento entre dos negocios y de permisos por rol.
- Códigos de error estables en español para el frontend (`errorCopy`): `EMPLOYEE_INACTIVE`, `EMPLOYEE_HAS_OPEN_SESSION`, `EMAIL_IN_USE`, `MODE_HAS_EMPLOYEES`, `MODE_OWNER_HAS_OPEN_SESSION`, `STALL_LAST_ACTIVE`, `STALL_HAS_OPEN_SESSION`, `OUTSIDE_SHIFT`.
- Compatibilidad: campos nuevos opcionales con defaults; no romper la app ya desplegada.
- Entregar el `openapi.json` actualizado y avisar al frontend para ejecutar su puerta G0.
