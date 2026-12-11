import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import { validateNewPassword } from "@/logic/passwordRules";
import { Sheet } from "@/ui/Sheet";
import { ActionButton, Banner, Field } from "@/ui/ui";
import { color, space, type as typography } from "@/ui/theme";

export function AccountSecuritySheet({
  visible,
  currentEmail,
  onClose,
  onSaved,
}: {
  visible: boolean;
  currentEmail: string | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [email, setEmail] = useState(currentEmail ?? "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const id = requestAnimationFrame(() => {
      setCurrentPassword("");
      setEmail(currentEmail ?? "");
      setNewPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setError("");
      setSaving(false);
    });
    return () => cancelAnimationFrame(id);
  }, [visible, currentEmail]);

  async function save() {
    if (saving) return;
    if (!currentPassword.trim()) {
      setError("Escribe tu contraseña actual.");
      return;
    }
    const emailTrimmed = email.trim();
    const emailChanged =
      Boolean(emailTrimmed) && emailTrimmed.toLowerCase() !== (currentEmail ?? "").toLowerCase();
    const wantsPassword = newPassword.length > 0 || confirmPassword.length > 0;
    if (!emailChanged && !wantsPassword) {
      setError("Indica un correo nuevo y/o una contraseña nueva.");
      return;
    }
    if (wantsPassword) {
      const check = validateNewPassword(newPassword, confirmPassword);
      if (!check.ok) {
        setError(check.error);
        return;
      }
    }
    setSaving(true);
    setError("");
    try {
      if (emailChanged) {
        await mesa.updateMe({ email: emailTrimmed, current_password: currentPassword });
      }
      if (wantsPassword) {
        await mesa.changePassword({
          current_password: currentPassword,
          new_password: newPassword,
        });
      }
      onSaved(
        emailChanged && wantsPassword
          ? "Correo y contraseña actualizados."
          : emailChanged
            ? "Correo actualizado."
            : "Contraseña actualizada.",
      );
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo actualizar la seguridad.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Seguridad de la cuenta"
      accessibilityLabel="Cambiar correo o contraseña"
      onEnter={() => void save()}>
      {error ? <Banner tone="error" text={error} /> : null}
      <Field
        label="Contraseña actual"
        value={currentPassword}
        onChangeText={setCurrentPassword}
        secureTextEntry={!showPassword}
        editable={!saving}
      />
      <Field
        label="Correo"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        editable={!saving}
      />
      <Field
        label="Nueva contraseña"
        optional
        value={newPassword}
        onChangeText={setNewPassword}
        secureTextEntry={!showPassword}
        editable={!saving}
      />
      <Field
        label="Confirmar nueva contraseña"
        optional
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        secureTextEntry={!showPassword}
        editable={!saving}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
        onPress={() => setShowPassword((value) => !value)}
        style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={[typography.caption, { color: color.muted }]}>
          {showPassword ? "Ocultar" : "Mostrar"} contraseña
        </Text>
      </Pressable>
      <View style={{ height: space[8] }} />
      <ActionButton label={saving ? "Guardando…" : "Guardar"} disabled={saving} onPress={() => void save()} />
    </Sheet>
  );
}
