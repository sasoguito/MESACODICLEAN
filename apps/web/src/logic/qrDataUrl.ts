/**
 * Renders a CoDi `qrString` to a PNG data URL for Image display.
 * Uses the `qrcode` package (web/Node); returns null if unavailable.
 */
export async function qrStringToDataUrl(qrString: string): Promise<string | null> {
  const value = qrString.trim();
  if (!value) return null;
  try {
    const QRCode = await import("qrcode");
    return await QRCode.toDataURL(value, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 240,
      color: { dark: "#0F1115", light: "#FFFFFF" },
    });
  } catch {
    return null;
  }
}
