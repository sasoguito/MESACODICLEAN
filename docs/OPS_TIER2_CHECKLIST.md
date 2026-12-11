# Checklist operativo (Etapa C / D) — humano

Tras mergear MESA #24/#25 y MESACODICLEAN F9 + Tier2 UI + Vercel cache:

## Demo (cuenta `santinegocio+qa-c@gmail.com`)

1. Empleados → **Editar / Baja** → dar de baja `MESA-TEMP-7110`.
2. Dejar activos: `MESA-UNO-4139` (inventario) y `MESA-DOS-1270` (caja).
3. Inventario → entradas para Papas, Chicharrones y Plátanos; día de caja abierto.

## CoDi real (cuando Pey apruebe CLABE)

1. Cuenta → Cobros con Pey → API key + CLABE aprobada + webhook → `pey_status: ready`.
2. Vender $0.01 CoDi → QR → liquidar en app bancaria → webhook confirma en caja y Supervisar.
3. Teléfono: arranque limpio, foto de producto, puesto inactivo no aparece en caja, cobro offline + sync.

## Deploys

- mesa-api Render en tip de `master`.
- mesacodiclean-web Vercel en tip de `main`.
- `cd apps/web && npm test` verde.
