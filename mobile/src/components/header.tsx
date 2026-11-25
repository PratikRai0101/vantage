import React from "react";
import { View } from "react-native";
import { useReplay } from "@/state/ReplayProvider";
import { Label, ui } from "./race-ui";
import { SessionPicker } from "./session-picker";

export function Header({
  title,
  subtitle = "Japanese Grand Prix",
  compact = false,
}: {
  title?: string;
  subtitle?: string;
  compact?: boolean;
}) {
  const { facts } = useReplay();
  return (
    <View
      style={[
        ui.row,
        { paddingBottom: compact ? 10 : 16, gap: 12, alignItems: "flex-end" },
      ]}
    >
      <View style={{ flexShrink: 1, gap: compact ? 4 : 6 }}>
        <Label size={13} muted>
          {subtitle} · {facts.year}
        </Label>
        <Label
          accessibilityRole="header"
          size={compact ? 28 : 32}
          style={{ fontWeight: "600", letterSpacing: -1 }}
        >
          {title ?? facts.circuit}
        </Label>
      </View>
      <SessionPicker />
    </View>
  );
}
