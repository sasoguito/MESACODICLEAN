/** Validación local del perfil del dueño (BusinessUpdateRequest). */

export type ProfileDraft = {
  businessName: string;
  ownerName: string;
  ownerPhone: string;
  backupPhone: string;
};

export type ProfileValidation = { ok: true } | { ok: false; error: string };

/** Solo dígitos. */
export function digitsOnlyPhone(value: string): string {
  return value.replace(/\D/g, "");
}

/** 10 dígitos nacionales (quita prefijo 52 si viene). */
export function nationalPhoneDigits(value: string): string {
  const digits = digitsOnlyPhone(value);
  if (digits.length === 12 && digits.startsWith("52")) return digits.slice(2);
  if (digits.length === 13 && digits.startsWith("521")) return digits.slice(3);
  return digits;
}

export function isTenDigitPhone(value: string): boolean {
  return nationalPhoneDigits(value).length === 10;
}

export function validateProfileDraft(draft: ProfileDraft): ProfileValidation {
  if (draft.businessName.trim().length < 2) {
    return { ok: false, error: "Escribe el nombre del negocio." };
  }
  if (draft.ownerName.trim().length < 2) {
    return { ok: false, error: "Escribe tu nombre." };
  }
  if (!isTenDigitPhone(draft.ownerPhone)) {
    return { ok: false, error: "El teléfono debe tener 10 dígitos." };
  }
  const backup = draft.backupPhone.trim();
  if (backup && !isTenDigitPhone(backup)) {
    return { ok: false, error: "El teléfono de respaldo debe tener 10 dígitos." };
  }
  return { ok: true };
}

export type ProfilePatch = {
  name?: string;
  owner_name?: string;
  owner_phone?: string;
  backup_phone?: string | null;
  photo_url?: string | null;
};

/** Compara borrador vs perfil actual; solo incluye campos que cambiaron. */
export function buildProfilePatch(
  draft: ProfileDraft & { photoUrl: string | null },
  current: {
    name: string;
    owner_name: string;
    owner_phone: string;
    backup_phone?: string | null;
    photo_url: string | null;
  },
): ProfilePatch {
  const patch: ProfilePatch = {};
  const name = draft.businessName.trim();
  const ownerName = draft.ownerName.trim();
  const ownerPhone = nationalPhoneDigits(draft.ownerPhone);
  const backupRaw = draft.backupPhone.trim();
  const backupPhone = backupRaw ? nationalPhoneDigits(backupRaw) : null;

  if (name !== current.name) patch.name = name;
  if (ownerName !== current.owner_name) patch.owner_name = ownerName;

  const currentOwnerDigits = nationalPhoneDigits(current.owner_phone);
  if (ownerPhone !== currentOwnerDigits) patch.owner_phone = ownerPhone;

  const currentBackup = current.backup_phone ? nationalPhoneDigits(current.backup_phone) : null;
  if (backupPhone !== currentBackup) patch.backup_phone = backupPhone;

  if (draft.photoUrl !== current.photo_url) patch.photo_url = draft.photoUrl;

  return patch;
}
