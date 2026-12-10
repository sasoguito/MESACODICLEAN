# MESA — Plan de trabajo para Cursor (9–15 dic 2026)

Cómo usar este documento: abre **un chat nuevo de Cursor por tarea**, en **Plan Mode**, pega el bloque "Prompt" de la tarea, revisa el plan que propone y recién entonces déjalo implementar. Al terminar corre `/verify` y haz un commit (`T1: ...`). No mezcles tareas en un mismo chat.

Ritmo sugerido: Fase 0 y 1 hoy y mañana (**congelar funcionalidad el 12**), Fase 2–3 el 11–12, Fase 4 (diseño) en paralelo solo en Vender y Cobro hasta el 13, Fase 5 el 13–14. Entrega el 14, con el 15 solo de margen.

---

## Fase 0 — Preparación (30 min)

1. Rama `main` limpia; crea `fix/hackaton`. `git tag baseline`.
2. Copia `.cursor/` y `docs/` de este kit a la raíz del repo. Borra el `.cursorrules` viejo (formato antiguo; su contenido ya está en `.cursor/rules/mesa-core.mdc`).
3. Raíz `.gitignore`: agrega `.env*`, `*.db`, `node_modules/`, `.expo/`, `dist/`.
4. Línea base: `cd apps/web && npm ci && npx tsc --noEmit`. Anota cualquier error previo: no es tuyo arreglarlo todo, pero sí saberlo.
5. ESLint: `package.json` declara `expo lint` pero no hay ESLint. Ejecuta `npx expo lint` y acepta que instale la configuración.

---

## Fase 1 — Críticos (bloquean la demo)

### T1 · Abrir la app sin internet NO cierra la sesión
**Archivos:** `src/auth/session.tsx`, `src/auth/storage.ts` (nuevo `profileCache`).
**Problema:** `session.tsx` borra tokens cuando `error.code === "RED"`.

**Prompt:**
> En `src/auth/session.tsx`, el arranque borra los tokens si `mesa.me()` falla por red. Cámbialo así: (1) guarda el último `Profile` en AsyncStorage con clave `mesa.profile.<user_id>`, **sin `business.photo_url`** (puede pesar 200 KB); (2) si `mesa.me()` falla con `ApiError.status === 401`, intenta refresh y, solo si el refresh también da 401, limpia tokens; (3) si falla por red, timeout o 5xx, conserva los tokens y usa el perfil cacheado; (4) si no hay caché y no hay red, muestra una pantalla "Sin conexión · Reintentar" en vez de mandar a login. (5) Si `refreshSession()` falla definitivamente durante el uso, llama `signOut()` local para que el guardia redirija a login. Agrega pruebas puras para la función que decide qué hacer según el error.

**Listo cuando:** modo avión + reabrir app → sigue en Vender con el perfil; token vencido real → login.

### T2 · Máquina de estados del cobro (arregla el QR viejo)
**Archivos:** nuevo `src/features/sell/useSaleFlow.ts`, `src/app/(app)/vender.tsx`.
**Problema:** tras pagar con CoDi, `sheet` queda en `"codi"` y el `intent` viejo; la siguiente venta muestra el QR anterior y oculta los botones de cobro.

**Prompt:**
> Refactoriza `vender.tsx` (397 líneas) extrayendo un hook `useSaleFlow` con `useReducer`. Estados: `{ kind: 'cart' } | { kind: 'cash', received } | { kind: 'codi', intent, status } | { kind: 'done', sale } | { kind: 'error', message }`. Acciones: `addItem`, `bump`, `openCash`, `openCodi`, `intentUpdated`, `paid`, `cancel`, `reset`. Regla: al llegar a `done` o `cancel` se limpian `cart`, `intent`, `received` y `draftKey`. Mueve la UI a componentes: `ProductGrid`, `CartBar`, `PaySheet`, `CodiSheet`, `SaleDone` en `src/features/sell/`. Sin cambiar endpoints. Agrega tests puros del reducer: pagar con CoDi y luego agregar un producto debe volver a mostrar Cobrar y Cobrar con CoDi sin intent previo.

### T3 · Una clave de idempotencia por borrador
**Archivos:** `useSaleFlow.ts`, `src/logic/money.ts` (`newKey` ya existe).

**Prompt:**
> Hoy `chargeCash` y `chargeCodi` llaman `newKey()` en cada intento, así que un reintento tras un GET fallido crea otra venta. Implementa `draftKey`: se genera al pasar el carrito de vacío a no vacío, se **regenera** cuando el carrito cambia (agregar, quitar, cambiar cantidad), y se reutiliza en todos los reintentos de cobro. Para CoDi usa `${draftKey}-codi`. Si `createSale` hace POST bien pero el GET de confirmación falla, reintenta solo el GET, nunca el POST. Tests: dos llamadas seguidas a cobrar sin cambiar el carrito usan la misma clave; tras modificar el carrito, otra.

### T4 · CoDi con verificación automática, expiración y salida
**Archivos:** `src/features/sell/CodiSheet.tsx`, `useSaleFlow.ts`.

**Prompt:**
> En `CodiSheet`: (1) polling cada 3 s a `mesa.verifyIntent(intent.id)` mientras el estado sea `pending`; detén el intervalo en `paid`, `expired`, `cancel` y al desmontar; si hay 3 errores de red seguidos, deja de insistir y muestra "Sin conexión, seguimos intentando" con reintento manual. (2) Cuenta regresiva `mm:ss` con `intent.expires_at`; al expirar muestra "El QR venció" y el botón **Generar nuevo QR** (nuevo `draftKey`). (3) Botón secundario **Cancelar** que regresa al carrito (el API no tiene endpoint para anular intents; la venta queda pendiente, así que no la presentes como cobrada). (4) Mantén "Ya pagué, verificar" como respaldo. (5) Al `paid`: háptico de éxito, pantalla `SaleDone` con folio, monto y "Nueva venta". No uses `setInterval` sin limpiar. Documenta en comentario que `status` válidos vienen del backend y trata los desconocidos como `pending`.

**Nota:** pregunta al dueño del backend qué `status` existen. Los del OpenAPI son `string`.

---

## Fase 2 — Altos

### T5 · Cola offline confiable
**Archivos:** `src/logic/offline.ts` → `src/features/sell/offlineQueue.ts`; pantalla nueva `src/app/(app)/pendientes.tsx`.
**Dependencias:** `@react-native-async-storage/async-storage`, `@react-native-community/netinfo`.

**Prompt:**
> Reescribe la cola offline: (1) almacenamiento en AsyncStorage (en web, localStorage), clave `mesa.offline.sales.<business_id>`; SecureStore tiene límites de tamaño y 50 ventas no caben. (2) Sin tope silencioso: al llegar a 200 ventas bloquea nuevas ventas offline con un mensaje claro. (3) Sincroniza en lotes de 50 (límite de `/sales/sync`). (4) Resultados `created` y `duplicate` salen de la cola; `error` pasa a una lista `failed` con el `detail` del servidor y el momento. (5) Sincroniza al volver la red (NetInfo), al volver la app a primer plano (AppState) y tras cada request exitoso. (6) Pantalla "Pendientes" accesible desde un pill del encabezado de Vender: lista de ventas en cola y por revisar, con **Reintentar** y **Descartar** (con confirmación). (7) Tests puros de la cola: lotes, duplicados, fallidos, tope.

### T6 · Fotos livianas
**Archivos:** `productos.tsx`, nuevo `src/logic/image.ts`.
**Dependencia:** `expo-image-manipulator`.

**Prompt:**
> En `pickPhoto` de `productos.tsx`, antes de guardar redimensiona la imagen a 320 px de lado largo, JPEG calidad 0.6, y exige que el data-URL final pese menos de 40 000 caracteres (el backend acepta 200 000, pero las listas descargan todas las fotos). Usa `allowsEditing` con aspecto 1:1. En listas usa `expo-image` con `cachePolicy="memory-disk"` y `recyclingKey`. Aplica lo mismo a las fotos de negocio y empleado si existen.

### T7 · Red con timeout y servidor dormido
**Archivos:** `src/api/client.ts`.

**Prompt:**
> En `raw()` agrega `AbortController` con timeout de 20 s (60 s para `/auth/*` la primera vez). Un abort lanza `ApiError(0, "TIMEOUT", ...)` distinto de `RED`. Añade un `warmUp()` que llama `GET /healthz` al abrir la app sin bloquear la UI; si tarda más de 4 s muestra un banner "Despertando el servidor, puede tardar unos segundos". Un solo reintento automático con espera de 1.5 s solo para GET idempotentes; nunca reintentes POST.

### T8 · WhatsApp honesto y simple
**Archivos:** `src/app/whatsapp.tsx`, `src/logic/whatsappPrefs.ts`.

**Prompt:**
> Simplifica el asistente a 3 pasos reales de Opción A: (1) teléfono del dueño, (2) qué avisos quiere recibir en este teléfono, (3) "Enviarme una prueba" que abre wa.me. **Elimina el campo "Token Meta"** y toda llamada a `connectWhatsapp`/`testWhatsapp` desde la UI. Cambia los textos: las preferencias son "de este teléfono" (hoy solo se guardan localmente, el servidor no las usa); `tested` se llama "Abrí WhatsApp con la prueba", nunca "Enviado". Mantén Omitir. En Empleados, "Invitar por WhatsApp" debe usar el `invite_url` que ya devuelve el alta si existe, además del código.

---

## Fase 3 — Medios y calidad

### T9 · Empleados
Decisión de producto **antes** de tocar código: el OpenAPI no tiene `PATCH /employees/{id}`.
- Si el backend lo agrega: pantalla de edición (nombre, apodo, teléfono, permisos, activo) con `postThenGet` equivalente `patchThenGet`.
- Si no: quita el banner "La API aún no expone PATCH…" y deja Crear / Nuevo código / Invitar; no muestres botones muertos.

### T10 · Pruebas que sirvan
**Prompt:**
> Sustituye los tests que solo buscan cadenas en archivos (`test_ui_contract.py`) por pruebas de comportamiento: reducer de venta, `draftKey`, cola offline, decisión de sesión, `pesosToCents`/`formatCents`, `tabsFor`/`canSell`. Usa `node --test` con `--experimental-strip-types` (ya lo usa `selftest.ts`) o `vitest`. Conserva el test de rutas contra `mesa-openapi.json` porque sí detecta rutas inventadas. Haz que `tests/live_smoke.py` exija `MESA_LIVE=1` y limpie o reutilice una cuenta de prueba (hoy crea cuentas nuevas en producción cada corrida). Añade `.github/workflows/ci.yml` con `npm ci`, `tsc`, `expo lint` y las pruebas.

### T11 · Flujos E2E (Maestro)
Flujos en `.maestro/`: `solo_efectivo.yaml` (2 papas + 3 plátanos + 3 chicharrones = $315, paga $500, cambio $185), `codi_ui.yaml` (llega al QR), `empleado_offline.yaml` (modo avión, venta, reconexión, sincroniza), `colaborativo_sin_vender.yaml` (el dueño no ve Vender).

---

## Fase 4 — Diseño de pantallas

### 4.0 Base: tokens y componentes (hacer primero)

**Prompt:**
> Crea `src/ui/theme.ts` y migra `ui/ui.tsx` y `logic/rules.ts` a él. Tokens:
> - Color: `ink #0F1115`, `muted #5B6270`, `line #E4E6EA`, `bg #FFFFFF`, `surface #F4F5F7`, `codi #FF6B00`, `ok #12A150`, `okSoft #E8F6EE`, `danger #D92D20`, `dangerSoft #FDECEA`, `warn #B54708`, `warnSoft #FEF0C7`.
> - Tipo (Inter): `display 40/44 bold` (solo totales), `title 26/32 bold`, `h2 20/26 semibold`, `body 16/22 regular`, `label 14/20 medium`, `caption 12/16 medium`. Dinero con `fontVariant: ['tabular-nums']`.
> - Espacio en escala de 4: 4, 8, 12, 16, 20, 24, 32. Radios: control 12, tarjeta 16, hoja 24, pill 999.
> - Sombras: una sola, solo para hojas inferiores.
> Nuevos componentes en `src/ui/`: `Money`, `Pill`, `Skeleton`, `EmptyState`, `ErrorState` (con Reintentar), `Sheet` (con safe area), `ListRow`, `IconButton`, `OfflinePill`, `Toast` (reemplaza banners de éxito). Todos con `accessibilityLabel`.
> **Decisión:** hoy `canvas` es gris `#F3F4F6`, pero tus reglas y Figma piden fondo blanco; usa blanco y separa con `surface` y líneas.

### 4.1 Pestañas
- Iconos en las tres variantes (`app-tabs.tsx` ya usa SF Symbols; `app-tabs.web.tsx` solo texto). Usa un set único (`@expo/vector-icons` o `lucide-react-native`) para iOS, Android y web.
- Pestaña activa: icono relleno + etiqueta negra; inactivas en `muted`. Insignia numérica en Ventas (por conciliar) y en Vender (pendientes offline).
- Respeta el inset inferior; altura 56 + inset.

### 4.2 Vender (la pantalla del video)
```
┌ Vender        [● Sin conexión · 2 pendientes] ┐
│ [Buscar producto…]     (chips: Todo Comida …)  │
│ ┌──────┐ ┌──────┐                              │
│ │ foto │ │ foto │  Mosaico 2 col. (3 en tablet)│
│ │ Papa │ │Plátano  Nombre 2 líneas, precio    │
│ │ $45  │ │ $45  │  Insignia negra con cantidad │
│ └──────┘ └──────┘  Agotado: gris + "Agotado"   │
├────────────────────────────────────────────────┤
│ 8 productos                $315.00  [ Cobrar ] │  ← barra colapsada
└────────────────────────────────────────────────┘
```
- Al tocar la barra o **Cobrar** se abre `PaySheet`: total en `display`; selector **Efectivo | CoDi**.
  - Efectivo: chips **Exacto · $50 · $100 · $200 · $500** + teclado numérico; **Cambio $185.00** en `ok`, tamaño `h2`; botón negro **Cobrar $315.00**.
  - CoDi: botón naranja de 56 px; luego QR grande (≥ 240 px), cuenta regresiva y estado "Esperando el pago…".
- `SaleDone`: icono ✓ verde, folio, total y **cambio enorme**; único botón **Nueva venta**.
- Mosaico: foto o inicial con color determinista por nombre (8 tonos suaves); tocar = agregar con háptico; mantener presionado = editar cantidad.
- Estados: skeleton de 6 mosaicos; vacío "Aún no hay productos" → **Registrar primer producto**; sin puesto → **Crear puesto**; día sin abrir → banner con **Abrir día** (no bloquea al dueño: se abre solo al cobrar, como hoy).
- Modo Colaborativo (dueño): no muestra mosaico de venta; muestra tablero "Hoy" y accesos.

### 4.3 Inicio / Supervisar
- Encabezado con nombre del negocio y modo como `Pill` (sin "·" encadenados).
- Tarjeta principal: **Ventas de hoy** en `display`; debajo, 3 mini-métricas (Efectivo · CoDi · Utilidad) en fila.
- "Por conciliar" (`por_conciliar_count`) como alerta amarilla con enlace a Ventas.
- Guía de inicio como lista de 3 pasos con check (Producto → Cuenta Pey → Primera venta), no un solo botón.
- Reemplaza los 4 botones outline apilados por una cuadrícula 2×2 de accesos con icono (Ventas, Pey, WhatsApp, Empleados).
- Elimina el banner técnico "Vender responde 403…".

### 4.4 Productos
- Lista con foto 56 px, nombre, precio, interruptor **Disponible** (usa `sold-out`/`available`) y menú ⋯ Editar.
- Alta/edición como `Sheet` a pantalla completa con foto arriba (cámara/galería), campos grandes y teclado numérico para precio.
- Buscador y chips de categoría. Estado vacío con ilustración simple y CTA.

### 4.5 Empleados
- Tarjeta por persona: avatar, apodo, permisos como `Pill`s (Vende · Merma · Entradas), código con botón **Copiar** y **Compartir por WhatsApp**.
- Formulario de alta en `Sheet`; los permisos como interruptores (`Switch`), no botones negro/outline.

### 4.6 Ventas y corte de caja
- Filtro Hoy / Ayer / Semana. Cada venta: folio, hora, método (icono), total; `por_conciliar` con `Pill` amarilla.
- **Corte de caja:** resumen esperado (efectivo, CoDi), campo "Efectivo contado", diferencia en verde/rojo, botón único **Cerrar día**.

### 4.7 Cuenta y asistentes (Pey 5 pasos, WhatsApp 3 pasos)
- Asistentes con barra de progreso, botón **Atrás** visible, un solo primario por paso. Pey: estado vivo de `onboarding-status` con checks por paso; mensaje claro cuando falte la CLABE o el secreto del webhook.
- Cuenta: secciones agrupadas (Negocio · Cobros con Pey · Avisos · Sesión). Cerrar sesión al final con confirmación.

### 4.8 Acceso (login, registro, empleado)
- Login: marca MESA arriba, un solo primario **Entrar**, "Crear negocio" y "Soy empleado" como enlaces de texto con área táctil amplia.
- Empleado: campo de código con auto-mayúsculas, formato `MESA-APODO-XXXX`, teclado adecuado y entrada directa a Vender.
- Mensajes de error traducidos (tabla `COPY` de `client.ts` ampliada); nada de códigos técnicos.

### 4.9 Calidad transversal
Skeletons, estados vacíos y errores en **todas** las listas; pull-to-refresh; `Toast` para éxitos breves; háptica (agregar, cobrar, error); soporte de texto grande; contraste AA; `accessibilityLabel` en cada botón; probar en teléfono pequeño (360 × 640) y en web a 480 px.

---

## Fase 5 — Demo y entrega

1. Cuenta demo con negocio sembrado (`seed-demo`) y empleado de prueba; documenta credenciales **solo** en las instrucciones de entrega, nunca en el README público si son reales.
2. Script de reseteo de datos demo (a cargo del dueño del backend o `seed-demo` + limpieza manual).
3. Un cobro real de $0.01 MXN contra `api.pey.mx` y verificación de que el webhook lo confirma.
4. Un solo build (EAS) y versión web si aplica, después de `tsc` + lint + pruebas + Maestro locales.
5. README del repo: qué es MESA, cómo probar, credenciales demo (si aplica), cómo correr pruebas y la **declaración de componentes previos** (backend FastAPI propio, uso de Cursor/Trae como asistentes).
6. Video de máx. 3 min: libreta y cajas de 20 → venta $315 con cambio → cobro CoDi real con app bancaria en pantalla → webhook confirma → corte de caja. Graba un respaldo.
7. Congela el despliegue tras entregar.

---

## Extras para Cursor

**Reglas y comandos (ya incluidos):** `.cursor/rules/*.mdc` (siempre activa + por archivo) y `/verify`. Crea más comandos con el mismo patrón si repites algo (por ejemplo `/nueva-pantalla`).

**Docs indexadas (@Docs):** en Cursor añade como docs personalizadas `https://docs.pey.mx`, la documentación de Expo Router y la de Expo SDK 58. Así el agente cita la API real de Pey en vez de inventarla.

**MCP recomendados** (verifica nombre y versión actuales antes de instalarlos; cambian rápido):
- **Figma (Dev Mode MCP):** para que el agente lea tus pantallas de Figma y respete medidas y colores.
- **Context7:** documentación actualizada de librerías en el contexto (útil con Expo/React Native recientes).
- **Playwright:** para probar la versión web (`expo start --web`) y sacar capturas; el cobro real se prueba en Expo Go.
- **GitHub:** abrir PRs/issues desde el chat (opcional si trabajas en una sola rama).
- **Expo MCP:** si tu versión de Expo lo ofrece, permite al agente leer logs y capturas del simulador.

**Buenas prácticas en Cursor:**
- Plan Mode primero, Agent después; un chat por tarea; contexto con `@archivo` en vez de pegar código.
- Puntos de control de Cursor o `git commit` por tarea para revertir fácil.
- Revisión previa a PR con el revisor automático de Cursor si lo tienes habilitado.
- Modelo más capaz para refactors (T2, T5), modelo rápido para ajustes visuales.
- Pide siempre "no cambies archivos fuera de la lista" y revisa el diff antes de aceptar.

**Qué NO delegar sin revisar:** `client.ts` (auth y reintentos), `offlineQueue.ts`, `useSaleFlow.ts`. Léelos línea por línea, porque ahí viven los errores que duelen en demo.
