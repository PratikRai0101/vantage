import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useSessions } from "@/state/ReplayProvider";
import { useTheme } from "@/theme/ThemeContext";
import { Icon, Label, ui } from "./race-ui";
import { selectionHaptic } from "./haptics";
import { Sheet } from "./sheet";

/** Which recording every tab is showing. The full race is read only when chosen. */
export function SessionPicker() {
  const { session, sessions, loading, error, selectSession } = useSessions();
  const { colors, brand } = useTheme();
  const [open, setOpen] = useState(false);
  const current = sessions.find((s) => s.id === (loading ?? session))!;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Recording: ${current.title}${loading ? ", loading" : ""}${error ? `, could not load: ${error}` : ""}. Change recording`}
        accessibilityState={{ busy: loading !== null }}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          ui.row,
          {
            minHeight: 44,
            gap: 6,
            paddingHorizontal: 12,
            borderRadius: 12,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.separator,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <View style={{ alignItems: "flex-end" }}>
          <Label size={13} style={{ fontWeight: "600" }}>
            {current.label}
          </Label>
          <Label size={11} mono muted>
            {error ? "Not loaded" : loading ? "Loading" : "Historical"}
          </Label>
        </View>
        {loading ? (
          <ActivityIndicator size="small" color={colors.secondaryText} />
        ) : (
          <Icon name="chevron" color={colors.secondaryText} size={16} />
        )}
      </Pressable>
      <Sheet title="Recording" visible={open} close={() => setOpen(false)}>
        {sessions.map((item) => {
          const selected = item.id === session;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                selectSession(item.id);
                selectionHaptic();
                setOpen(false);
              }}
              style={{
                minHeight: 64,
                paddingVertical: 12,
                justifyContent: "center",
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.separator,
              }}
            >
              <Label
                style={{
                  fontWeight: "600",
                  color: selected ? brand.primary : colors.text,
                }}
              >
                {item.title}
              </Label>
              <Label muted size={13}>
                {item.detail}
              </Label>
            </Pressable>
          );
        })}
        {error ? (
          <Label accessibilityRole="alert" size={13} style={{ marginTop: 16 }}>
            The last recording could not be read: {error}
          </Label>
        ) : null}
      </Sheet>
    </>
  );
}
