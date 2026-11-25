import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Modal, ScrollView, View } from "react-native";
import { useTheme } from "@/theme/ThemeContext";
import { Button, Icon, Label, ui } from "./race-ui";

export function Sheet({
  title,
  visible,
  close,
  children,
}: {
  title: string;
  visible: boolean;
  close: () => void;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const [reducedMotion, setReducedMotion] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReducedMotion(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReducedMotion,
    );
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return (
    <Modal
      visible={visible}
      animationType={reducedMotion ? "none" : "slide"}
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <View
        style={{ flex: 1, backgroundColor: colors.background, paddingTop: 24 }}
      >
        <View
          style={[
            ui.row,
            { paddingHorizontal: 20, paddingBottom: 16, gap: 12 },
          ]}
        >
          <Label
            accessibilityRole="header"
            size={22}
            style={{ flex: 1, fontWeight: "600" }}
          >
            {title}
          </Label>
          <Button onPress={close} accessibilityLabel="Close">
            <Icon name="close" color={colors.text} />
          </Button>
        </View>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 60 }}
        >
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}
