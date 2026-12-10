# MESA

Punto de venta para puestos, mercados y tianguis. El backend vive en `https://mesa-api-z7ww.onrender.com` y este repo no lo modifica.

Diseño: [MESA POS en Figma](https://www.figma.com/design/8bsB0HBRfBlZxLz87Tmmmm).

## Pestañas por rol

- Dueño Solo: Inicio, Vender, Productos, Ventas, Cuenta
- Dueño Colaborativo: Supervisar, Productos, Ventas, Empleados, Cuenta
- Empleado: Vender, Fiados, Inventario, Mi Turno

## Verlo en el teléfono

```bash
cd apps/web
npx expo start
```

Abre Expo Go (SDK 58) y escanea el QR. No hace falta un build de EAS en cada corrección.

## Navegador

```bash
cd apps/web
npx expo start --web
```

El API en vivo puede bloquear CORS en el navegador. El cobro real se prueba en Expo Go.

## Comprobar

```bash
cd apps/web && npx tsc --noEmit
python3 -m pytest tests/test_ui_contract.py
```

Asistentes: `/pey` (5 pasos) y `/whatsapp` (3 pasos, Opción A con wa.me).
