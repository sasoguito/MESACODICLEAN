import { color, radius, size } from "../ui/theme.ts";

/**
 * Constantes de producto + aliases de tokens.
 * Colores/radios viven en `src/ui/theme.ts`; aquí se reexportan para no romper pantallas.
 */
export const rules = {
  guideZeroProducts: "Registrar primer producto",
  guideHasProducts: "Hacer primera venta",
  cobrarHeight: size.cobrarHeight,
  codiHeight: size.codiHeight,
  codiColor: color.codi,
  ink: color.ink,
  /** Fondo de pantalla: blanco (antes gris #F3F4F6). */
  canvas: color.bg,
  paper: color.bg,
  muted: color.muted,
  line: color.line,
  soft: color.surface,
  radius: radius.control,
  cashQuick: [50, 100, 200, 500] as const,
} as const;
