/**
 * Reglas de contraseña nueva alineadas a OwnerRegisterRequest.password
 * en contracts/mesa-openapi.json (minLength: 8).
 */
export const MIN_PASSWORD_LENGTH = 8;

export type PasswordValidation =
  | { ok: true }
  | { ok: false; error: string };

export function validateNewPassword(password: string, confirm: string): PasswordValidation {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `La contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
    };
  }
  if (password !== confirm) {
    return { ok: false, error: "Las contraseñas no coinciden." };
  }
  return { ok: true };
}
