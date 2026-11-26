import React, { memo, useCallback, useEffect, useRef } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useReplay, useReplayClock } from "@/state/ReplayProvider";
import { useTheme } from "@/theme/ThemeContext";
import { formatClock } from "@/replay";
import { Label } from "./race-ui";
import { selectionHaptic } from "./haptics";

const Chip = memo(function Chip({
  title,
  detail,
  label,
  active,
  index = -1,
  onPress,
  onLeft,
}: {
  title: string;
  detail: string;
  label: string;
  active: boolean;
  index?: number;
  onPress: (index: number) => void;
  onLeft?: (index: number, x: number) => void;
}) {
  const { colors, brand } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onLayout={(event) => onLeft?.(index, event.nativeEvent.layout.x)}
      onPress={() => {
        onPress(index);
        selectionHaptic();
      }}
      style={({ pressed }) => ({
        minHeight: 52,
        justifyContent: "center",
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: active ? brand.primary : "transparent",
        backgroundColor: colors.secondaryBackground,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Label size={13} style={{ fontWeight: "600" }}>
        {title}
      </Label>
      <Label mono muted size={11}>
        {detail}
      </Label>
    </Pressable>
  );
});

/** Recorded events to jump to, led by the closest fight at the current cursor. */
export function MomentStrip() {
  const { engine, state } = useReplay();
  const time = useReplayClock();
  const battle = engine.closestBattle(time);
  const jump = useCallback(
    (index: number) => engine.jumpTo(engine.moments[index]),
    [engine],
  );
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lefts = useRef<number[]>([]);
  // A whole race has far more moments than fit: keep the one around the cursor in view.
  const upcoming = engine.moments.findIndex((m) => m.time + 4 >= time);
  const target = upcoming < 0 ? engine.moments.length - 1 : upcoming;
  const wanted = useRef(-1);
  const reveal = useCallback((index: number) => {
    const x = index > 0 ? lefts.current[index] : 0;
    if (x !== undefined)
      scroll.current?.scrollTo({ x: Math.max(0, x - 20), animated: false });
  }, []);
  // Chips lay out after the first effect, e.g. when a deep link opens mid-race.
  const keepLeft = useCallback(
    (index: number, x: number) => {
      lefts.current[index] = x;
      if (index === wanted.current) reveal(index);
    },
    [reveal],
  );
  useEffect(() => {
    wanted.current = target;
    reveal(target);
  }, [engine, target, reveal]);
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel="Recorded moments"
      style={{ marginHorizontal: -20, flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
    >
      {battle ? (
        <Chip
          title="Closest now"
          detail={`${battle.chaser.code}–${battle.ahead.code} ${battle.interval.toFixed(3)}s`}
          label={`Closest recorded pair now: ${battle.chaser.name} behind ${battle.ahead.name}, ${battle.interval.toFixed(3)} seconds. Show in Battle`}
          active={
            state.camera === "battle" &&
            state.selected === battle.chaser.number &&
            state.compare === battle.ahead.number
          }
          onPress={() => engine.focusBattle(battle)}
        />
      ) : null}
      {engine.moments.map((moment, index) => (
        <Chip
          key={`${moment.time}-${moment.selected}`}
          title={moment.title}
          detail={`${formatClock(moment.time)} · ${moment.detail}`}
          label={`Jump to ${formatClock(moment.time)}: ${moment.title}, ${moment.detail}`}
          active={time >= moment.seek && time <= moment.time + 4}
          index={index}
          onPress={jump}
          onLeft={keepLeft}
        />
      ))}
    </ScrollView>
  );
}

/** Marks on the scrubber rail. Decorative: the strip is the accessible control. */
export const MomentTicks = memo(function MomentTicks({
  width,
}: {
  width: number;
}) {
  const { engine, data } = useReplay();
  const { colors } = useTheme();
  if (width <= 0) return null;
  return (
    <>
      {engine.moments.map((moment) => (
        <View
          key={`${moment.time}-${moment.selected}`}
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 9,
            left: (moment.time / data.window.duration) * width - 1,
            width: 2,
            height: 7,
            borderRadius: 1,
            backgroundColor: colors.secondaryText,
          }}
        />
      ))}
    </>
  );
});
