# MESA

Punto de venta móvil. El backend vive en `https://mesa-api-z7ww.onrender.com` y esta carpeta no lo modifica.

## Verlo en el teléfono

```bash
cd apps/web
npx expo start
```

Abre Expo Go (SDK 58) y escanea el QR. No hace falta un build de EAS.

## Ver las pantallas en el navegador

```bash
cd apps/web
npx expo start --web
```

El navegador puede bloquear las llamadas al API por CORS. Expo Go no tiene ese límite: ahí sí entran login, ventas y CoDi contra el servidor real.

## Comprobar

```bash
cd apps/web && npx tsc --noEmit
python3 -m pytest tests/test_ui_contract.py
```

Las pantallas están en [Figma](https://www.figma.com/design/8bsB0HBRfBlZxLz87Tmmmm).
