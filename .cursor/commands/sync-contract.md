Sincroniza el contrato OpenAPI del frontend con el API productivo cuando el backend cambie un endpoint (Etapa 1 / `docs/BACKEND_SPEC_V2.md`).

1. Descarga el OpenAPI vivo:
   `curl -sS "$EXPO_PUBLIC_API_URL/openapi.json"` (default `https://mesa-api-z7ww.onrender.com/openapi.json`).
2. Regenera / actualiza `contracts/mesa-openapi.json` con ese JSON (formateado, sin secretos).
3. Ajusta `apps/web/src/api/types.ts` y `apps/web/src/api/client.ts` solo a lo que el contrato declare.
4. Si un campo o ruta del plan **no** está en el OpenAPI, no lo inventes: documenta el hueco y detente.
5. Corre `cd apps/web && npm run typecheck && npm test` y el pytest de contrato UI si aplica (`/verify`).

Repo backend de referencia: `sasoguito/MESA` (mesa-api). Frontend: este repo (`MESACODICLEAN`).
