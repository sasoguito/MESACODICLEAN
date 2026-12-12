/** Formato de acceso empleado: MESA-APODO-XXXX */

const CODE_RE = /^MESA-[A-Z0-9]{2,20}-[A-Z0-9]{4}$/;

/** Mayúsculas, solo A-Z 0-9 y guiones; colapsa guiones repetidos. */
export function formatEmployeeCodeInput(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-/, "")
    .slice(0, 32);
}

export function isEmployeeCodeShape(code: string): boolean {
  return CODE_RE.test(code.trim().toUpperCase());
}

export function employeeInviteMessage(name: string, code: string): string {
  return `Hola ${name}, tu código MESA es ${code}. Entra a https://mesacodiclean-web.vercel.app y toca «Soy empleado».`;
}
