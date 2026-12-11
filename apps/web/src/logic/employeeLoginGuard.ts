export type SessionProfileLike = {
  user: { role: string };
} | null | undefined;

/** True si hay perfil de dueño cargado en esta app/navegador. */
export function hasOwnerSession(profile: SessionProfileLike): boolean {
  return profile?.user.role === "owner";
}

export function ownerSessionOverwriteCopy(): string {
  return "Tienes una sesión de dueño activa en este navegador; al entrar como empleado se cerrará la de dueño";
}
