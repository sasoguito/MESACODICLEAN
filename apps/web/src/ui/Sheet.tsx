import { useEffect, useRef, type ReactNode } from "react";
import { Modal, Platform, Pressable, ScrollView, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { sheetKeyAction, shouldRestoreFocus } from "@/ui/sheetKeys";
import { color, fontFamily, radius, shadow, space, type as typography } from "@/ui/theme";

export function Sheet({
  visible,
  onClose,
  title,
  children,
  accessibilityLabel,
  style,
  fullscreen = false,
  /** En web: Enter dispara esta acción (botón primario de la hoja). */
  onEnter,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  /** Pantalla completa (alta/edición). Por defecto hoja inferior. */
  fullscreen?: boolean;
  onEnter?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const openerRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  const onEnterRef = useRef(onEnter);
  const visibleRef = useRef(visible);

  useEffect(() => {
    onCloseRef.current = onClose;
    onEnterRef.current = onEnter;
  }, [onClose, onEnter]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") {
      visibleRef.current = visible;
      return;
    }

    const prevVisible = visibleRef.current;
    visibleRef.current = visible;

    if (visible && !prevVisible) {
      openerRef.current = document.activeElement;
    }

    if (!visible) {
      if (shouldRestoreFocus(prevVisible, visible)) {
        const opener = openerRef.current;
        openerRef.current = null;
        if (opener && typeof (opener as HTMLElement).focus === "function") {
          try {
            (opener as HTMLElement).focus();
          } catch {
            // ignore focus restore failures
          }
        }
      }
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const action = sheetKeyAction(event.key, {
        hasPrimary: Boolean(onEnterRef.current),
        targetTag: target?.tagName,
        contentEditable: Boolean(target?.isContentEditable),
      });
      if (action === "close") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (action === "primary" && onEnterRef.current) {
        event.preventDefault();
        onEnterRef.current();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [visible]);

  if (fullscreen) {
    return (
      <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
        <View
          accessibilityLabel={accessibilityLabel ?? title ?? "Hoja"}
          style={[
            {
              flex: 1,
              backgroundColor: color.bg,
              paddingTop: Math.max(insets.top, space[12]),
              paddingBottom: Math.max(insets.bottom, space[16]),
            },
            style,
          ]}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: space[16],
              marginBottom: space[12],
              minHeight: 44,
            }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              onPress={onClose}
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: space[4] }}>
              <Text style={[typography.body, { fontFamily: fontFamily.semibold }]}>Cerrar</Text>
            </Pressable>
            {title ? (
              <Text style={[typography.h2, { flex: 1, textAlign: "center" }]} numberOfLines={1}>
                {title}
              </Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            <View style={{ width: 64 }} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: space[16], paddingHorizontal: space[16], paddingBottom: space[32] }}>
            {children}
          </ScrollView>
        </View>
      </Modal>
    );
  }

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
