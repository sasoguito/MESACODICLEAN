/** MESA design tokens — fuente única para color, tipo, espacio y sombra. */

export const color = {
  ink: "#0F1115",
  /** Texto secundario: ≥4.5:1 sobre `bg` (AA cuerpo). */
  muted: "#555C6A",
  line: "#E4E6EA",
  bg: "#FFFFFF",
  surface: "#F4F5F7",
  /** Naranja CoDi: ≥3:1 con texto blanco en botones. */
  codi: "#E86200",
  /** Éxito: ≥4.5:1 sobre `okSoft` y `bg`. */
  ok: "#0C7A3A",
  okSoft: "#E8F6EE",
  danger: "#D92D20",
  dangerSoft: "#FDECEA",
  warn: "#B54708",
  warnSoft: "#FEF0C7",
} as const;

export const fontFamily = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
} as const;

/** Inter scale: size / lineHeight / weight. */
export const type = {
  display: {
    fontFamily: fontFamily.bold,
    fontSize: 40,
    lineHeight: 44,
    color: color.ink,
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 26,
    lineHeight: 32,
    color: color.ink,
  },
  h2: {
    fontFamily: fontFamily.semibold,
    fontSize: 20,
    lineHeight: 26,
    color: color.ink,
  },
  body: {
    fontFamily: fontFamily.regular,
    fontSize: 16,
    lineHeight: 22,
    color: color.ink,
  },
  label: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 20,
    color: color.ink,
  },
  caption: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 16,
    color: color.muted,
  },
  /** Dinero: tabular-nums (aplicado junto al tamaño). */
  money: {
    fontVariant: ["tabular-nums"] as ["tabular-nums"],
  },
} as const;

export const space = {
  4: 4,
  8: 8,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
} as const;

export const radius = {
  control: 12,
  card: 16,
  sheet: 24,
  pill: 999,
} as const;

/** Una sola sombra, solo para hojas inferiores (Sheet / CartBar). */
export const shadow = {
  sheet: {
    shadowColor: "#0F1115",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 8,
  },
} as const;

export const size = {
  cobrarHeight: 52,
  codiHeight: 56,
  controlHeight: 52,
  iconButton: 44,
  tabBar: 56,
} as const;

export const theme = {
  color,
  fontFamily,
  type,
  space,
  radius,
  shadow,
  size,
} as const;

export type Theme = typeof theme;
