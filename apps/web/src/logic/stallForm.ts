export type StallFormInput = {
  name: string;
  address?: string;
  /** Nombres de puestos activos (comparación sin mayúsculas). */
  activeNames: string[];
};

export type StallFormResult =
  | { ok: true; name: string; address: string | null }
  | { ok: false; error: string };

/** Valida alta de puesto: nombre obligatorio y no repetido entre activos. */
export function validateStallForm(input: StallFormInput): StallFormResult {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Escribe el nombre del puesto." };
  const needle = name.toLowerCase();
  if (input.activeNames.some((item) => item.trim().toLowerCase() === needle)) {
    return { ok: false, error: "Ya hay un puesto activo con ese nombre." };
  }
  const address = (input.address ?? "").trim();
  return { ok: true, name, address: address || null };
}
