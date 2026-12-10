import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import type { TextInputProps } from "react-native";

import { IconButton } from "@/ui/IconButton";
import { color } from "@/ui/theme";
import { Field } from "@/ui/ui";

type PasswordFieldProps = Omit<TextInputProps, "secureTextEntry" | "right"> & {
  label: string;
};

/**
 * Campo de contraseña con ojo para mostrar/ocultar.
 * La visibilidad se reinicia al desmontar (estado local).
 */
export function PasswordField({
  label,
  autoCapitalize,
  autoCorrect,
  textContentType = "password",
  autoComplete = "password",
  ...props
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <Field
      {...props}
      label={label}
      secureTextEntry={!visible}
      autoCapitalize={visible ? "none" : autoCapitalize}
      autoCorrect={visible ? false : autoCorrect}
      textContentType={textContentType}
      autoComplete={autoComplete}
      right={
        <IconButton
          label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          accessibilityState={{ selected: visible }}
          onPress={() => setVisible((current) => !current)}>
          <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={22} color={color.muted} />
        </IconButton>
      }
    />
  );
}
