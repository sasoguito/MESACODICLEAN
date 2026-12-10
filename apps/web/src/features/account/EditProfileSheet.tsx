import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { BusinessOut } from "@/api/types";
import { pickCompressedSquarePhoto, takeCompressedSquarePhoto } from "@/logic/image";
import { buildProfilePatch, nationalPhoneDigits, validateProfileDraft } from "@/logic/profileRules";
import { Sheet } from "@/ui/Sheet";
import { ActionButton, Avatar, Banner, Field } from "@/ui/ui";
import { space, type as typography } from "@/ui/theme";

export function EditProfileSheet({
  visible,
  business,
  onClose,
  onSaved,
}: {
  visible: boolean;
  business: BusinessOut;
  onClose: () => void;
  onSaved: (updated: BusinessOut) => void;
}) {
  const [businessName, setBusinessName] = useState(business.name);
  const [ownerName, setOwnerName] = useState(business.owner_name);
  const [ownerPhone, setOwnerPhone] = useState(nationalPhoneDigits(business.owner_phone));
  const [backupPhone, setBackupPhone] = useState(
    business.backup_phone ? nationalPhoneDigits(business.backup_phone) : "",
  );
  const [photoUrl, setPhotoUrl] = useState<string | null>(business.photo_url);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    // Diferir el reset al abrir para no setState síncrono en el efecto (lint).
    const id = requestAnimationFrame(() => {
      setBusinessName(business.name);
      setOwnerName(business.owner_name);
      setOwnerPhone(nationalPhoneDigits(business.owner_phone));
      setBackupPhone(business.backup_phone ? nationalPhoneDigits(business.backup_phone) : "");
      setPhotoUrl(business.photo_url);
      setError("");
      setSaving(false);
    });
    return () => cancelAnimationFrame(id);
  }, [visible, business]);

  async function applyPhoto(result: Awaited<ReturnType<typeof pickCompressedSquarePhoto>>) {
    if (!result.ok) {
      if (result.reason === "cancel") return;
      setError(result.message);
      return;
    }
    setError("");
    setPhotoUrl(result.dataUrl);
  }

  async function save() {
    if (saving) return;
    const draft = { businessName, ownerName, ownerPhone, backupPhone };
    const check = validateProfileDraft(draft);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    const patch = buildProfilePatch({ ...draft, photoUrl }, business);
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setError("");
    try {
      const updated = await mesa.updateBusiness(patch);
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar el perfil.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      fullscreen
      visible={visible}
      onClose={() => {
        if (saving) return;
        onClose();
      }}
      title="Editar perfil"
      accessibilityLabel="Editar perfil">
      {error ? <Banner tone="error" text={error} /> : null}
      <View style={{ alignItems: "center", gap: space[12] }}>
        <Avatar
          name={businessName || ownerName || "N"}
          photoUrl={photoUrl}
          size={120}
          recyclingKey={`profile-edit-${business.id}`}
        />
        <View style={{ flexDirection: "row", gap: space[8], width: "100%" }}>
          <View style={{ flex: 1 }}>
            <ActionButton
              tone="outline"
              label="Cámara"
              disabled={saving}
              onPress={() => void takeCompressedSquarePhoto().then(applyPhoto)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ActionButton
              tone="outline"
              label="Galería"
              disabled={saving}
              onPress={() => void pickCompressedSquarePhoto().then(applyPhoto)}
            />
          </View>
        </View>
      </View>
      <Field
        label="Nombre del negocio"
        value={businessName}
        onChangeText={setBusinessName}
        editable={!saving}
      />
      <Field label="Tu nombre" value={ownerName} onChangeText={setOwnerName} editable={!saving} />
      <Field
        label="Teléfono"
        keyboardType="phone-pad"
        value={ownerPhone}
        onChangeText={setOwnerPhone}
        editable={!saving}
      />
      <Field
        label="Teléfono de respaldo"
        optional
        keyboardType="phone-pad"
        value={backupPhone}
        onChangeText={setBackupPhone}
        editable={!saving}
      />
      <Text style={[typography.caption]}>
        El correo y la contraseña aún no se pueden cambiar desde aquí.
      </Text>
      <ActionButton label="Guardar" disabled={saving} onPress={save} />
    </Sheet>
  );
}
