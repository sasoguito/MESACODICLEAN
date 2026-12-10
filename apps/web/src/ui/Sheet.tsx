import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { color, radius, shadow, space, type as typography } from "@/ui/theme";

export function Sheet({
  visible,
  onClose,
  title,
  children,
  accessibilityLabel,
  style,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15, 17, 21, 0.36)" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar hoja"
          onPress={onClose}
          style={{ flex: 1 }}
        />
        <View
          accessibilityLabel={accessibilityLabel ?? title ?? "Hoja"}
          style={[
            {
              backgroundColor: color.bg,
              borderTopLeftRadius: radius.sheet,
              borderTopRightRadius: radius.sheet,
              paddingHorizontal: space[16],
              paddingTop: space[12],
              paddingBottom: Math.max(insets.bottom, space[16]),
              maxHeight: "92%",
              ...shadow.sheet,
            },
            style,
          ]}>
          <View
            style={{
              alignSelf: "center",
              width: 36,
              height: 4,
              borderRadius: 2,
              backgroundColor: color.line,
              marginBottom: space[12],
            }}
          />
          {title ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: space[12],
              }}>
              <Text style={typography.title}>{title}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                onPress={onClose}
                style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: space[8] }}>
                <Text style={[typography.label, { color: color.muted }]}>Cerrar</Text>
              </Pressable>
            </View>
          ) : null}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space[12] }}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
