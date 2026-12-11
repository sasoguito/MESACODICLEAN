> Guía de la API, traída del repo MESA. Los comandos asumen la raíz de este monorepo.

# MESA

POS multi-negocio para productos en general, pensado para negocios informales en México. Cada dueño vincula su propia cuenta de **Pey** (API key + CLABE) y MESA nunca toca el dinero.

> **Estado:** backend P0–P6 en producción + frontend Expo P7 en `apps/web` (vender, catálogo, inventario, CoDi, corte, **cola offline de efectivo**). APK preview vía EAS (`eas build -p android --profile preview`). Web Expo estática en Blueprint Render (`mesa-web`).

## Demo rápida

| Qué | Dónde |
|---|---|
| API viva | https://mesa-api-z7ww.onrender.com/healthz |
| Frontend | `apps/web` (Expo / React Native) + export web (`npm run export:web`) |
| Web Render | `mesa-web` en `render.yaml` (SPA Expo; CORS ya apunta a `https://mesa-web.onrender.com`) |
| Presentación | `docs/presentacion` — pitch interactivo de MESA |
| APK | EAS preview — **bloqueado sin `EXPO_TOKEN` / `eas login`** |

### Flujo del día (vendedor)

1. **Abrir día** — en Vender, elige puesto y abre caja (efectivo inicial).
2. **Vender** — toca productos, cobra en efectivo o CoDi QR (efectivo sin red → cola offline → `POST /sales/sync`).
3. **Cerrar** — “Cerrar caja del día” → Corte: cuenta efectivo, confirma, guarda.

```bash
# Frontend local
cd apps/web
npm install
npx expo start

# Export estático para Render (mesa-web)
cd apps/web
EXPO_PUBLIC_API_URL=https://mesa-api-z7ww.onrender.com npm run export:web

# Preview Android (requiere cuenta Expo / EAS + EXPO_TOKEN)
cd apps/web
eas build -p android --profile preview
```

La app usa `EXPO_PUBLIC_API_URL` (en EAS/CI ya apunta a `https://mesa-api-z7ww.onrender.com`).

> **P7 pendiente de infra:** el cron `mesa-attendance` (02:00 UTC ≈ 20:00 CDMX) ya manda `afternoon_summary`; el trigger `daily_report` vía `POST /reports/daily` aún no está cableado en el script (requiere cambio en `apps/api`, fuera de este realineamiento). APK sigue bloqueada sin login EAS.

## Stack

- **Backend:** FastAPI + SQLAlchemy 2.0 async + Alembic + Pydantic v2
- **Base de datos:** PostgreSQL en producción; SQLite (`aiosqlite`) solo para desarrollo/pruebas locales
- **Auth:** JWT (access 30 min) + refresh rotativo (30 días), contraseñas argon2id, login de empleado por código
- **Rate limit:** Redis en producción, fallback en memoria para desarrollo
- **Deploy:** Render (API + PostgreSQL) + GitHub Actions + EAS (APK Android)
- **Frontend:** Expo / React Native en `apps/web`

## Estructura

```
apps/web/                   # Expo Router + React Native (POS)
apps/api/
  app/
    main.py                 # app factory, CORS, logging, /healthz
    core/                   # settings, DB async, JWT/argon2, rate limit, teléfonos
    models/                 # negocio, usuarios, empleados, puestos, productos, stock, movimientos, gastos, sesiones, ventas, pey_integrations, payment_intents, webhook_events, attendance, cash_cuts, notifications
    schemas/                # requests/responses P1–P5
    services/               # ventas, cliente Pey, pagos CoDi, onboarding, webhooks, cortes de caja, notificaciones
    api/v1/                 # auth, businesses, employees, stalls, products, stock, inventory, expenses, day_sessions, sales, integrations, payments, cash-cuts, attendance, notifications
    api/webhooks.py         # POST /api/webhooks/pey/{token}
  alembic/                  # migraciones P1–P5
  tests/                    # auth, tenancy, catálogo, seed, inventario, gastos, ventas
  Dockerfile
  pyproject.toml
  .env.example
docker-compose.yml          # artefacto local con Postgres + Redis + API
render.yaml                 # API + PostgreSQL para Render
.github/workflows/backend-ci.yml  # ruff + mypy + pytest + migración
```

## Requisitos

- Python **3.12+** (probado localmente con 3.15)
- SQLite local (incluido con Python)
- Docker/PostgreSQL/Redis **no** son necesarios para correr P0–P2 en local

## Arranque local

```bash
cd apps/api
python -m pip install -e ".[dev]"
cp .env.example .env          # ajusta JWT_SECRET si quieres
python -m alembic upgrade head
python -m uvicorn app.main:app --reload
```

- API: `http://127.0.0.1:8000`
- Salud: `GET http://127.0.0.1:8000/healthz`
- Documentación: `http://127.0.0.1:8000/docs`

La base local `mesa_dev.db` se crea sola con la migración. No se versiona (`.gitignore`).

## Variables de entorno

| Variable | Uso | Default local |
|---|---|---|
| `ENVIRONMENT` | `development`, `test` o `production` | `development` |
| `DATABASE_URL` | SQLAlchemy async URL | `sqlite+aiosqlite:///./mesa_dev.db` |
| `JWT_SECRET` | Firma de access tokens (32+ caracteres) | valor solo para desarrollo |
| `ACCESS_TOKEN_MINUTES` | Vida del access token | `30` |
| `REFRESH_TOKEN_DAYS` | Vida del refresh token | `30` |
| `CORS_ORIGINS` | Orígenes separados por coma | `http://localhost:8081,http://localhost:19006` |
| `REDIS_URL` | Rate limit distribuido | vacío (memoria) |
| `RATE_LIMIT_LOGIN_ATTEMPTS` | Intentos por ventana | `10` |
| `RATE_LIMIT_WINDOW_SECONDS` | Ventana de rate limit | `60` |
| `APP_BASE_URL` | Base para links de invitación | `http://127.0.0.1:8000` |
| `ENCRYPTION_KEY` | Fernet para API key/secreto/CLABE de Pey (generar con `Fernet.generate_key()`) | vacío |
| `PEY_BASE_URL` | API de Pey | `https://api.pey.mx` |
| `PEY_QR_EXPIRATION_SECONDS` | Expiración de QR CoDi en Pey (0 o ≥360) | `360` |
| `PEY_POLL_INTERVAL_SECONDS` | Mínimo entre consultas de estado a Pey | `10` |
| `PEY_WEBHOOK_TOLERANCE_SECONDS` | Tolerancia de firma Standard Webhooks | `300` |

En producción, `DATABASE_URL` acepta el formato de Render (`postgresql://`) y lo convierte a `postgresql+asyncpg://`.

## Endpoints P1/P2/P3

### Auth y negocio

| Método | Ruta | Acceso |
|---|---|---|
| `GET` | `/healthz` | Público |
| `GET` | `/` | Público |
| `POST` | `/api/v1/auth/register-owner` | Público |
| `POST` | `/api/v1/auth/login` | Público |
| `POST` | `/api/v1/auth/employee/login` | Público (código de empleado) |
| `POST` | `/api/v1/auth/refresh` | Público (refresh token) |
| `POST` | `/api/v1/auth/logout` | Público (refresh token) |
| `GET` | `/api/v1/auth/me` | Dueño o empleado |
| `GET` | `/api/v1/businesses/me` | Dueño o empleado (solo su negocio) |
| `PATCH` | `/api/v1/businesses/me` | Solo dueño |
| `POST` | `/api/v1/businesses/me/seed-demo` | Solo dueño |
| `POST` | `/api/v1/employees` | Solo dueño |
| `GET` | `/api/v1/employees` | Solo dueño |
| `GET` | `/api/v1/employees/{id}` | Dueño (su negocio) o empleado (solo él) |

### Catálogo, puestos, stock, inventario y gastos

| Método | Ruta | Acceso |
|---|---|---|
| `POST` | `/api/v1/stalls` | Solo dueño |
| `GET` | `/api/v1/stalls` | Dueño (todos); empleado (solo su puesto) |
| `GET` | `/api/v1/stalls/{id}` | Dueño; empleado (solo su puesto) |
| `PATCH` | `/api/v1/stalls/{id}` | Solo dueño |
| `DELETE` | `/api/v1/stalls/{id}` | Solo dueño (desactiva, no borra historial) |
| `POST` | `/api/v1/products` | Solo dueño |
| `GET` | `/api/v1/products` | Dueño o empleado; filtros `category`, `available_only` |
| `GET` | `/api/v1/products/{id}` | Dueño o empleado |
| `PATCH` | `/api/v1/products/{id}` | Solo dueño |
| `DELETE` | `/api/v1/products/{id}` | Solo dueño (marca agotado) |
| `POST` | `/api/v1/products/{id}/sold-out` | Solo dueño |
| `POST` | `/api/v1/products/{id}/available` | Solo dueño |
| `GET` | `/api/v1/stock` | Dueño; empleado (solo su puesto); filtros `stall_id`, `product_id` |
| `POST` | `/api/v1/inventory/entries` | Dueño; empleado con `can_log_merchandise` en su puesto |
| `POST` | `/api/v1/inventory/waste` | Dueño; empleado con `can_log_waste_expense` en su puesto |
| `POST` | `/api/v1/inventory/returns` | Dueño; empleado con `can_sell` en su puesto |
| `GET` | `/api/v1/inventory/movements` | Dueño; empleado (solo su puesto); filtros y paginación |
| `POST` | `/api/v1/expenses` | Dueño; empleado con `can_log_waste_expense` en su puesto |
| `GET` | `/api/v1/expenses` | Dueño; empleado (solo su puesto); filtros de fecha y puesto |

- `seed-demo` es idempotente: crea “Puesto principal” si no existe, los productos Papas $45, Plátanos $45 y Chicharrones $30, y deja stock inicial en cero.
- Entradas por caja: `box_size` `20`, `10`, `5` o `personalizada` con `box_units`; también `mode: "unidad"` con `units`.
- Merma con motivo `roto|vencido|consumo_empleado|robo|otro`; stock insuficiente devuelve **409** sin modificar existencias.
- **Devolución P2** reingresa stock y registra movimiento sin venta. La devolución ligada a venta vive en `/sales/{id}/returns` (P3) y reembolsa sin alterar el total de la venta.
- Todo movimiento y gasto guarda `business_id` y `created_by_user_id`; un recurso de otro negocio devuelve **404**.
- Los montos se guardan en centavos enteros.

### Sesiones de día, ventas en efectivo y offline

| Método | Ruta | Acceso |
|---|---|---|
| `POST` | `/api/v1/day-sessions` | Dueño; empleado con `can_sell` en su puesto |
| `GET` | `/api/v1/day-sessions/current` | Dueño (todos); empleado (solo su puesto) |
| `POST` | `/api/v1/day-sessions/{id}/close` | Dueño; empleado con `can_sell` en su puesto |
| `POST` | `/api/v1/sales` | Dueño; empleado con `can_sell` en su puesto |
| `GET` | `/api/v1/sales` | Dueño; empleado (solo su puesto); filtros `stall_id`, `day_session_id`, fechas y paginación |
| `GET` | `/api/v1/sales/{id}` | Dueño; empleado (solo su puesto) |
| `POST` | `/api/v1/sales/{id}/returns` | Dueño; empleado con `can_sell` en su puesto |
| `POST` | `/api/v1/sales/sync` | Dueño; empleado con `can_sell` en su puesto (lote offline de 1–50) |

- Una sola sesión abierta por puesto; el índice único parcial lo garantiza también bajo concurrencia.
- El folio es secuencial por negocio (`V-000001`, `V-000002`, …) y se asigna bajo bloqueo de la fila del negocio.
- El cliente solo manda `product_id` y `quantity`; precios y totales se calculan en el servidor. Efectivo recibido y cambio se guardan en centavos.
- Descuento de stock atómico: se bloquean las filas en orden, se valida todo el carrito y no se permite stock negativo; si falta una línea no se descuenta ninguna.
- `POST /sales` es idempotente por `(business_id, idempotency_key)`: el replay devuelve **200** con la misma venta; la misma key con otro carrito/monto devuelve **409** `IDEMPOTENCIA_CONFLICTO`.
- Una venta online exige sesión abierta y puesto activo. Una venta offline puede sincronizarse a una sesión ya cerrada solo si `client_created_at <= closed_at`; fuera de esa ventana devuelve **409** `FUERA_DE_SESION`.
- `POST /sales/sync` procesa cada venta por separado y responde por elemento con `created`, `duplicate` o `error`, sin abortar el lote completo.
- La devolución ligada valida la cantidad restante por partida, reingresa stock opcionalmente (`restock`) y registra el reembolso; no modifica el total original de la venta.
- Los movimientos `venta` y `devolucion` guardan `sale_id`; la cola durable del cliente se implementa en P7, pero el contrato backend ya es idempotente y reanudable.
- P3 no incluye Pey, corte de caja ni frontend.

### Pey, CoDi y guía de vinculación (P4)

| Método | Ruta | Acceso |
|---|---|---|
| `GET` | `/api/v1/integrations/pey` | Solo dueño (estado enmascarado) |
| `PUT` | `/api/v1/integrations/pey/api-key` | Solo dueño |
| `PUT` | `/api/v1/integrations/pey/webhook-secret` | Solo dueño |
| `POST` | `/api/v1/integrations/pey/bank-account` | Solo dueño (CLABE 18 dígitos + dígito verificador) |
| `POST` | `/api/v1/integrations/pey/bank-account/refresh` | Solo dueño |
| `POST` | `/api/v1/integrations/pey/test-001` | Solo dueño (QR real de $0.01) |
| `DELETE` | `/api/v1/integrations/pey` | Solo dueño |
| `GET` | `/api/v1/businesses/me/onboarding-status` | Solo dueño (guía paso a paso) |
| `POST` | `/api/v1/payments/codi-intents` | Dueño o empleado con `can_sell` (carrito o `sale_id`) |
| `GET` | `/api/v1/payments/intents/{id}` | Dueño; empleado (solo su puesto) — poll verificado |
| `POST` | `/api/v1/payments/intents/{id}/verify` | Dueño; empleado (solo su puesto) — fuerza verificación |
| `POST` | `/api/webhooks/pey/{webhook_token}` | Público (firma Standard Webhooks verificada) |

**Flujo de estados de la guía:** `sin_conectar → key_guardada → clabe_pendiente → clabe_activa → webhook_configurado → vinculado`. `onboarding-status` devuelve los 5 pasos con estado `done|current|pending|error` y la acción siguiente (abrir portal, guardar key, registrar CLABE, configurar webhook, probar $0.01).

**Reglas P4:**

- La API key, el secreto del webhook y la CLABE se guardan cifradas con Fernet (`ENCRYPTION_KEY`); solo se exponen máscaras (`pk_live…a1b2`) y últimos 4 dígitos.
- El webhook usa URL única por negocio (`/api/webhooks/pey/<token>`); la firma se verifica contra el secreto de ese negocio (Standard Webhooks, HMAC-SHA256, tolerancia configurable) y se cruza `apiKeyId` con la key registrada. Firma inválida → 401 `FIRMA_INVALIDA`; token desconocido → 404.
- Deduplicación por `webhook_id` y `transaction_id` en `webhook_events`: un webhook repetido devuelve 202 `duplicate` y **no vuelve a descontar stock ni a duplicar la venta**.
- Un cobro CoDi crea la venta en `pending` y un `payment_intent`; el stock se descuenta solo cuando el pago se verifica (webhook o poll con transacción `PAID` en Pey). Segundo pago distinto, monto que no coincide o expiración → venta `por_conciliar` e `intent` `mismatch|expired`; QR desconocido → evento `orphan`.
- `POST /payments/codi-intents` es idempotente por `idempotency_key` y exige la integración **vinculada**; comparte key con una venta de efectivo → 409 `IDEMPOTENCIA_CONFLICTO`.
- El QR de verificación de $0.01 se crea contra Pey real y, al confirmarse el pago (webhook o poll), marca la integración **vinculado** (`linked_at`, `test_paid_at`).
- **Bloqueo conocido:** en este workspace no hay una API key real de Pey ni `.env`; las pruebas usan un cliente Pey simulado y webhooks firmados localmente. El flujo externo real de $0.01 queda listo para ejecutar en cuanto se provea una key del dueño.

### Corte de caja y colaborativo (P5)

| Método | Ruta | Acceso |
|---|---|---|
| `POST` | `/api/v1/cash-cuts` | Solo dueño (cierra la sesión del puesto) |
| `GET` | `/api/v1/cash-cuts` | Solo dueño (historial, filtro `stall_id`) |
| `POST` | `/api/v1/attendance/respond` | Solo empleado (`¿Mañana vas? 1=Sí 2=No voy 3=Voy tarde`) |
| `POST` | `/api/v1/attendance/check-in` | Solo empleado (`¿Ya llegaste?`, idempotente) |
| `GET` | `/api/v1/attendance` | Dueño (todos, filtros `work_date`/`employee_id`); empleado (solo su registro) |
| `POST` | `/api/v1/attendance/{id}/cover` | Solo dueño (cubrir una ausencia) |
| `GET` | `/api/v1/notifications` | Dueño (inbox + whatsapp); empleado (solo inbox); filtros `channel`, `unread_only` |
| `POST` | `/api/v1/notifications/{id}/read` | Dueño o empleado de su negocio |

**Corte de caja:**

- Esperado efectivo = fondo inicial + ventas pagadas en efectivo − gastos en efectivo − devoluciones de ventas en efectivo, todo de la sesión del puesto. Esperado CoDi = ventas CoDi `paid` (verificadas); tarjeta = ventas `paid` con tarjeta.
- `contado` vs esperado → `completo` / `faltante` / `sobrante`; si hay diferencia, `reason` es obligatoria (422 `MOTIVO_REQUERIDO`).
- Crear el corte **cierra la sesión** y bloquea ventas nuevas en ese puesto (409 `SESION_CERRADA`); un segundo corte de la misma sesión → 409 `CORTE_YA_EXISTE`.
- El resultado llega al buzón (trigger `cash_cut`); **no** genera WhatsApp (no es uno de los 5 casos).

**Colaborativo y política de avisos:**

- Asistencia por empleado y fecha: `present|late|absent|covered`, con check-in real (`checked_in_at`) y cobertura asignada por el dueño (`covered_by`).
- Responder **"No voy"** crea notificación `employee_no_go` en inbox **y** en canal whatsapp (dedupe por empleado/fecha) y devuelve `coverage_url` (`wa.me` prellenado) + `coverage_payload` para el panel de cobertura. **"Sí voy"**, **"Voy tarde"** y **check-in** van **solo al buzón** (triggers `attendance`/`checkin`), nunca a WhatsApp.
- Una venta normal no crea notificación de ningún tipo; WhatsApp solo se emite para los 5 triggers: `daily_report`, `codi_reconciled`, `codi_not_received`, `employee_no_go`, `product_sold_out` (los 4 restantes se cablearon en P6, ver abajo).

### Reportes y dashboard (P6)

| Método | Ruta | Acceso |
|---|---|---|
| `GET` | `/api/v1/reports/summary?period=today\|week\|month&compare=true` | Solo dueño |
| `GET` | `/api/v1/reports/export.csv?period=...` | Solo dueño (descarga CSV, montos en formato MXN `$#,##0.00`) |
| `POST` | `/api/v1/reports/daily` | Solo dueño (genera el reporte del día; `{report_date}` opcional) |

**Resumen (`/summary`):** ventas totales pagadas con desglose por método (efectivo/CoDi/tarjeta) y conteo de `por_conciliar`, totales por puesto y por empleado (las ventas del dueño aparecen como "Dueño"), gastos (total y conteo), merma (piezas y valor estimado al precio actual), utilidad = ventas − gastos − merma, faltante acumulado de cortes del periodo, top 5 productos por monto vendido y lista de agotados (`is_available=false` o stock total 0 en todos los puestos). Con `compare=true` incluye el periodo anterior (hoy↔ayer, semana↔semana previa, mes↔mes previo) y el % de cambio de ventas. Ventanas calculadas en la timezone del negocio (`America/Mexico_City` por defecto).

**CSV (`/export.csv`):** sección de resumen en MXN + detalle de ventas del periodo (folio, puesto, empleado, método, estado, total), con `Content-Disposition: attachment`.

**Reporte diario (`/daily`):** calcula el resumen del día y crea la notificación `daily_report` (inbox + whatsapp, dedupe `daily_report:{negocio}:{fecha}`: una sola vez por negocio/día aunque se llame varias veces). El mensaje resume ventas por método, gastos, merma, utilidad, por conciliar, faltante de corte y agotados. **La programación 7–8 PM es infraestructura de worker/cron (P7): este endpoint es exactamente lo que el cron debe invocar una vez al día.**

**Avisos cableados en P6 (todos con dedupe):**

- `codi_not_received`: al expirar un intent CoDi sin pago verificado → venta `por_conciliar` + "Pago CoDi de $X en Puesto Y no llegó" (whatsapp + inbox, dedupe por intento).
- `codi_reconciled`: cuando un pago verificado (webhook o poll) llega a una venta que estaba `por_conciliar` → "Se concilió pago CoDi de $X en Puesto Y. Folio Z." (dedupe por venta/transacción).
- `product_sold_out`: al llegar el stock a 0 en un puesto por venta de efectivo, venta CoDi verificada o merma → "Se acabaron X en Puesto Y" (dedupe por producto/puesto/día, sin spam).
- `daily_report`: descrito arriba.
- El buzón sigue recibiendo todos los eventos; ninguna venta normal genera WhatsApp.

### Código de empleado

Formato global único: `MESA-<APODO>-<4 dígitos>` (ej. `MESA-JUAN-3877`). El empleado entra con ese código y recibe un JWT limitado a su negocio. El dueño también recibe un `invite_url` con token para el flujo de WhatsApp de fases posteriores.

### Aislamiento multi-tenant

- Toda tabla de negocio lleva `business_id`.
- Toda consulta se filtra por el `business_id` del JWT.
- Un dueño que pide un recurso de otro negocio recibe **404**.
- Un empleado solo puede ver su propio perfil; pedir otro empleado devuelve **403**.
- El token de acceso incluye `business_id`, `role` y `employee_id`; se valida contra la base en cada request.

## Pruebas

```bash
cd apps/api
python -m pytest
python -m ruff check .
python -m mypy app
python -m alembic check
```

Cobertura P1 + P2 + P3 + P4 + P5 + P6 (92 pruebas):

- Registro crea negocio + dueño; email duplicado → 409
- Login correcto/incorrecto; rate limit → 429
- Refresh rota tokens; reutilización revoca la familia; logout revoca
- Empleado entra con código; código en minúsculas funciona
- Empleado inactivo → 403
- Empleado no puede crear empleados ni editar el negocio
- Dueño A no ve empleado de B (404); listados solo del negocio propio
- Validación de teléfonos, password y bearer obligatorio
- El hash de contraseña y los tokens no se exponen en respuestas
- Seed idempotente: 1 puesto, 3 productos, stock en cero sin duplicados
- Caja de 20 × 3 = 60; caja de 10 × 2 = 20; personalizada 7 × 2 = 14; unidad = 1
- Stock separado por puesto y consulta filtrada por `stall_id`/`product_id`
- Merma descuenta y stock insuficiente → 409 sin cambiar existencias
- Devolución reingresa stock aunque no exista nivel previo
- Empleado sin `can_log_merchandise` no registra entradas; sí merma/gasto con permiso y solo en su puesto
- Dueño B recibe 404 en puestos, productos, stock, movimientos y gastos de A
- Gastos con monto positivo, origen `cash|transfer`, filtros por puesto y fecha
- Sesión única por puesto; cierre bloquea venta online y la segunda apertura/cierre → 409
- Venta manual 2 Papas + 3 Plátanos + 3 Chicharrones = **$315**, recibido **$500**, cambio **$185**, folio `V-000001`
- Replay con la misma `idempotency_key` devuelve la misma venta y no vuelve a descontar stock; payload distinto → 409
- Stock insuficiente en una línea → 409 y ninguna existencia cambia
- Venta offline a sesión cerrada solo dentro de `client_created_at <= closed_at`; fuera de ventana → 409
- Lote offline devuelve `created|duplicate|error` por venta y no aborta las válidas
- Devolución ligada a partida: reingresa stock, respeta cantidad restante, permite `restock=false` y no altera el total
- Empleado solo vende/devuelve en su puesto y con `can_sell`; ventas y sesiones de otro negocio → 404
- Fernet round-trip de la API key; key no-Fernet deriva correctamente; enmascarado de credenciales
- CLABE de 18 dígitos con dígito verificador válido/inválido; conversión centavos↔pesos solo en el borde Pey
- Firma Standard Webhooks válida/tamper/firma mala/cabeceras faltantes/fuera de tolerancia
- Onboarding: estados `sin_conectar → … → vinculado`, enmascarado de key, CLABE inválida → 422, sin API key → 409
- Endpoints Pey solo del dueño; el empleado recibe 403/404
- Verificación $0.01: webhook firmado marca el intent `paid` y la integración `vinculado`; segundo webhook (mismo id o mismo `transaction_id`) → `duplicate` sin efectos
- Venta CoDi: webhook verificado marca la venta `paid` y descuenta stock una sola vez; webhook duplicado no duplica venta ni stock
- Segundo pago distinto → venta `por_conciliar` + evento `mismatch`; monto que no coincide → `mismatch`; QR desconocido → `orphan`
- Firma inválida → 401; token de webhook desconocido → 404; `apiKeyId` que no coincide → 401
- Poll verificado marca `paid` con fuente `poll` y el webhook posterior del mismo `transaction_id` → `duplicate`
- Poll expirado → intent `expired` y venta `por_conciliar` (+ aviso `codi_not_received` whatsapp/inbox en P6)
- CoDi sin vincular → 409 `PEY_NO_VINCULADO`; empleado cobra en su puesto y 404 en otro
- Misma `idempotency_key` en efectivo y CoDi → 409 `IDEMPOTENCIA_CONFLICTO`; el replay de efectivo sigue 200
- Corte: esperado = fondo + ventas efectivo − gastos efectivo − devoluciones efectivo; contado $300 vs esperado $315 → `faltante` $15 con motivo; CoDi verificado $0.01 cuenta en esperado CoDi
- Corte exacto → `completo` sin motivo; sobrante sin motivo → 422; corte cierra sesión y la venta posterior → 409 `SESION_CERRADA`; segundo corte → 409 `CORTE_YA_EXISTE`
- Corte solo dueño (empleado 403); sesión de otro negocio → 404; historial filtrado por puesto
- "No voy" → whatsapp + inbox (dedupe por empleado/fecha) y `coverage_url` wa.me; "sí voy"/"voy tarde"/check-in → solo inbox
- Check-in idempotente (mismo `checked_in_at`, una sola notificación); cobertura solo sobre ausencia (409 si no) y con empleado activo del negocio (404)
- Respond/check-in solo empleados (dueño 403); listado de asistencia: dueño ve todos, empleado solo su registro
- Marcar notificación leída; cross-negocio → 404; servicio `notify` rechaza triggers fuera de la lista y nunca crea canal whatsapp para triggers no autorizados
- Una venta normal no crea ninguna notificación
- Flujo P6: venta efectivo $315 + CoDi $0.01 verificado + gasto $25 + merma 3 Papas → resumen del día cuadra (ventas $315.01 = efectivo $315.00 + CoDi $0.01; gastos $25.00; merma 3 pzas = $135.00; utilidad $155.01), con totales por puesto/empleado y top productos
- Comparación `compare=true`: periodo anterior incluido con % de cambio; sin datos previos el % es `null`
- CSV: encabezados en MXN (`$315.00`), detalle por folio con método/estado y `Content-Disposition: attachment`
- Reporte diario: `POST /reports/daily` idempotente — una sola notificación whatsapp + una inbox por negocio/día; el cuerpo incluye ventas, gastos, merma, utilidad y agotados
- `codi_not_received`: intent expirado → venta `por_conciliar` + aviso whatsapp/inbox; re-verificar no duplica el aviso
- `codi_reconciled`: webhook tardío sobre venta `por_conciliar` → pagada + "Se concilió pago CoDi de $0.01 … Folio …"; webhook duplicado → `duplicate` sin duplicar aviso
- `product_sold_out`: merma/venta a stock 0 → aviso único por producto/puesto/día (re-agotar el mismo día no repite); aparece en la lista de agotados del resumen
- Reportes solo dueño (empleado 403 `SOLO_DUENO`); dueño de otro negocio ve totales en cero

## Docker y Render

Los artefactos están listos, pero **no se ejecutaron en esta máquina** (no hay Docker/PostgreSQL/Redis locales):

- `docker-compose.yml`: Postgres 16 + Redis 7 + API, con migración al arrancar.
- `render.yaml`: `mesa-api` + PostgreSQL; el arranque aplica migraciones y expone `/healthz`.
- `.github/workflows/ci.yml`: instala, corre ruff, mypy, `alembic upgrade head` sobre SQLite y pytest.

Para producción, usa PostgreSQL y Redis gestionados y define `JWT_SECRET`/`ENCRYPTION_KEY` como secretos. Nunca subas `.env` ni claves de Pey a GitHub.

## Seguridad

- API keys de Pey solo en backend, cifradas con Fernet (P4), nunca en frontend, GitHub, logs ni WhatsApp.
- Webhooks firmados y verificados (P4); ningún cobro CoDi/tarjeta se marca pagado sin verificación.
- Dinero en centavos; conversión a pesos solo en el borde con Pey.
- Contraseñas argon2id; refresh tokens hasheados en base de datos.
- Rate limit en login/registro/login de empleado.
- CORS restringido por variable de entorno.

## Siguiente fase

**P7 (en curso):** pulido + demo + **APK Android con EAS Build** (`preview`, `.apk`) + **web Expo en Render** (`mesa-web` en Blueprint) + **cola offline del cliente** (efectivo → AsyncStorage → `POST /sales/sync`). La APK debe abrir, hacer login, vender en efectivo, cobrar CoDi verificado y operar offline para efectivo; no se acepta solo la web. Bloqueo actual: EAS sin `EXPO_TOKEN`. El cron de las 8 PM CDMX ya corre asistencia/`afternoon_summary`; falta cablear `daily_report` en el script de API.
