# MESA

Punto de venta para puestos, mercados y tianguis. Este repo es el monorepo: la app en `apps/web` y la API en `apps/api`.

La API de producción sigue en [https://mesa-api-z7ww.onrender.com](https://mesa-api-z7ww.onrender.com). La app usa `EXPO_PUBLIC_API_URL` y, si no está definida, ese mismo host.

La web se publica en Vercel (`mesacodiclean-web`). En Render, `CORS_ORIGINS` de `mesa-api` tiene que incluir el origen HTTPS de esa web (además de `https://mesa-web.onrender.com` si el sitio estático del blueprint sigue activo).

Diseño: [MESA POS en Figma](https://www.figma.com/design/8bsB0HBRfBlZxLz87Tmmmm).

## Qué hay

| Ruta | Qué es |
|---|---|
| `apps/web` | App Expo (iOS, Android y web) |
| `apps/api` | API FastAPI, migraciones Alembic y tests |
| `docker-compose.yml` | Postgres, Redis y API en local |
| `render.yaml` | Blueprint de `mesa-api`, `mesa-web`, cron y Postgres |
| `docs/backend.md` | Contratos, variables y arranque de la API |
| `docs/presentacion` | Pitch estático |

## App

```bash
cd apps/web
npm ci
npx expo start
```

En el teléfono, Expo Go (SDK 58) y el QR. En el navegador, `npx expo start --web`. El cobro real se prueba en Expo Go: el API en vivo puede bloquear CORS en el navegador si el origen no está en `CORS_ORIGINS`.

Para el sitio estático del blueprint: `npm run export:web` (publica `dist/`).

## API

```bash
cd apps/api
python -m pip install -e ".[dev]"
cp .env.example .env
python -m alembic upgrade head
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Salud: `GET http://127.0.0.1:8000/healthz`. Docs: `http://127.0.0.1:8000/docs`.

Con Docker, desde la raíz: `docker compose up --build`.

## Pestañas por rol

- Dueño Solo: Inicio, Vender, Productos, Ventas, Cuenta
- Dueño Colaborativo: Supervisar, Productos, Ventas, Empleados, Cuenta
- Empleado: Vender, Fiados, Inventario, Mi Turno

## Comprobar

```bash
cd apps/web && npm run typecheck && npm run lint && npm test
python3 -m pytest tests/test_ui_contract.py
cd apps/api && ruff check . && mypy app && python -m alembic upgrade head && pytest
```

Asistentes: `/pey` (5 pasos) y `/whatsapp` (3 pasos, Opción A con wa.me).
