import { forwardRef } from "react";
import { Pressable, Text, View, type ViewProps } from "react-native";

import { TabGlyph } from "@/components/tabIcons";
import type { TabIcon } from "@/logic/tabs";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

type Props = ViewProps & {
  label: string;
  icon: TabIcon;
  badge?: number;
  isFocused?: boolean;
  onPress?: (event: unknown) => void;
  onLongPress?: (event: unknown) => void;
};

export const TabBarItem = forwardRef<View, Props>(function TabBarItem(
  { label, icon, badge = 0, isFocused = false, style, ...props },
  ref,
) {
  const tint = isFocused ? color.ink : color.muted;
  const count = badge > 99 ? "99+" : badge > 0 ? String(badge) : null;

  return (
    <Pressable
      ref={ref as never}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={count ? `${label}, ${count}` : label}
      {...props}
      style={[
        {
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          minHeight: 56,
          paddingTop: space[4],
        },
        style,
      ]}>
      <View>
        <TabGlyph icon={icon} focused={isFocused} color={tint} />
        {count ? (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              position: "absolute",
              top: -4,
              right: -10,
              minWidth: 16,
              height: 16,
              paddingHorizontal: 4,
              borderRadius: radius.pill,
              backgroundColor: color.ink,
              alignItems: "center",
              justifyContent: "center",
            }}>
            <Text
              style={{
                color: color.bg,
                fontFamily: fontFamily.semibold,
                fontSize: 10,
                lineHeight: 12,
              }}>
              {count}
            </Text>
          </View>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        style={[
          typography.caption,
          {
            color: tint,
            fontFamily: isFocused ? fontFamily.semibold : fontFamily.medium,
            textAlign: "center",
          },
        ]}>
        {label}
      </Text>
    </Pressable>
  );
});
