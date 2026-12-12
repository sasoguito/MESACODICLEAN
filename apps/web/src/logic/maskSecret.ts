/** Enmascara credenciales en UI; Copiar/WhatsApp siguen usando el valor real. */

/** Conserva esquema/host y el prefijo `/webhooks/pey/`; oculta el resto del path. */
export function maskWebhookUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    const match = parsed.pathname.match(/^(.*?\/webhooks\/pey\/).+/i);
    if (match) {
      return `${parsed.protocol}//${parsed.host}${match[1]}••••••`;
    }
    const segments = parsed.pathname.split("/");
    if (segments.length > 1 && segments[segments.length - 1]) {
      segments[segments.length - 1] = "••••••";
      return `${parsed.protocol}//${parsed.host}${segments.join("/")}`;
    }
    return `${parsed.protocol}//${parsed.host}/••••••`;
  } catch {
    if (/\/webhooks\/pey\//i.test(trimmed)) {
      return trimmed.replace(/(\/webhooks\/pey\/).+$/i, "$1••••••");
    }
    return "••••••";
  }
}

/** Prefijo antes del último segmento + `••••` (ej. `MESA-NOMBRE-••••`). */
export function maskEmployeeCode(code: string): string {
  const trimmed = code.trim();
  if (!trimmed) return "";
  const lastDash = trimmed.lastIndexOf("-");
  if (lastDash > 0) {
    return `${trimmed.slice(0, lastDash)}-••••`;
  }
  if (/^MESA/i.test(trimmed)) return "MESA-••••";
  return "••••";
}
