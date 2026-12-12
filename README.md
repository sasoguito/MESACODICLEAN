# Mesa

Punto de venta para puestos, mercados y tianguis. La aplicación combina una web móvil (Expo/React Native) con una API FastAPI.

**Repositorio:** https://github.com/sasoguito/MESACODICLEAN

## Demo para el jurado

- **App en vivo:** https://mesacodiclean-web.vercel.app
- **Presentación interactiva:** https://mesa-pitch-mu.vercel.app
- **Video pitch (61 s):** https://drive.google.com/file/d/1IWWu66B1Jrjnp2UVmLMTKxyRVdxWrz07/view?usp=sharing

## Ruta de evaluación en 2 minutos

1. Abre la app en vivo e inicia sesión como dueño con `[CORREO_DUENO]` y `[CONTRASENA_DUENO]`.
2. Revisa **Supervisar** para ver ventas, CoDi y ventas netas; entra a **Ventas → Corte** para comparar el efectivo esperado.
3. Abre **Empleados** para revisar el acceso por rol y prueba la experiencia de venta con `[CODIGO_EMPLEADA]`.
4. Si necesitas contexto del producto, abre la presentación interactiva o reproduce el video pitch.

Los valores entre corchetes son placeholders deliberados. No se publican credenciales ni códigos reales en este repositorio.

## Arquitectura Pey + CoDi

La app crea cobros QR de CoDi mediante Pey y confirma pagos con webhooks y consulta de respaldo. El endpoint de webhook valida firma y ventana temporal y responde `202 Accepted`; los tokens de URL se redactan de los logs y no se registran secretos. Si hace falta reconciliar el estado, la API consulta `GET /transaction/codi/qr/{id}` en Pey.

Las credenciales de Pey y otros secretos se cifran en el servidor antes de persistirse. La autenticación separa los roles de dueño y empleado: el dueño puede supervisar y administrar, mientras que los permisos de empleado limitan sus operaciones al puesto asignado.

## Estructura y desarrollo

| Ruta | Contenido |
|---|---|
| `apps/web` | App Expo para iOS, Android y web |
| `apps/api` | API FastAPI, migraciones Alembic y pruebas |
| `docs/presentacion` | Presentación estática |

Para levantar la app, ejecuta `npm ci` y `npx expo start` dentro de `apps/web`. Para la API, instala `apps/api` con `python -m pip install -e ".[dev]"`, configura `.env`, aplica migraciones con `python -m alembic upgrade head` y arranca `uvicorn app.main:app --reload` desde `apps/api`.

La API de producción está en https://mesa-api-z7ww.onrender.com. La app web se publica en Vercel y la API debe permitir su origen en `CORS_ORIGINS`.

## Pestañas por rol

- Dueño Solo: Inicio, Vender, Productos, Ventas, Cuenta.
- Dueño Colaborativo: Supervisar, Productos, Ventas, Empleados, Cuenta.
- Empleado: Vender, Fiados, Inventario, Mi Turno.
