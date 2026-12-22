import React, { memo, useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { useReplay, useReplayClock } from "@/state/ReplayProvider";
import { useTheme } from "@/theme/ThemeContext";
import { formatClock, formatGap, lastCompletedLap, type DriverSnapshot } from "@/replay";
import { Button, Label, Screen, ui } from "@/components/race-ui";
import { Header } from "@/components/header";
import { selectionHaptic } from "@/components/haptics";
import { ReplayTransport } from "@/components/replay-controls";
import { ageText, lapTime, teamColor } from "@/components/replay-format";

type RowProps = {
  number: number;
  position: number | null;
  code: string;
  name: string;
  color: string | null;
  available: boolean;
  status: string;
  selected: boolean;
  gapLabel: string;
  gapAge: string;
  lastLap: string;
  tyreLap: string;
  onSelect: (number: number) => void;
};

/** Primitive props only: a clock tick commits just the rows whose text changed. */
const TimingRow = memo(function TimingRow(row: RowProps) {
  const { colors, brand } = useTheme();
  return (
    <Pressable
      disabled={!row.available}
      accessibilityRole="button"
      accessibilityState={{ disabled: !row.available, selected: row.selected }}
      accessibilityLabel={`Position ${row.position ?? "unknown"}, ${row.name}, ${row.gapLabel}${row.available ? ". View on Race" : ". Stationary stream, unavailable for selection"}`}
      onPress={() => row.onSelect(row.number)}
      style={{
        paddingVertical: 10,
        paddingHorizontal: 8,
        marginHorizontal: -8,
        borderBottomWidth: 0.5,
        borderBottomColor: colors.separator,
        backgroundColor: row.selected
          ? colors.secondaryBackground
          : "transparent",
        opacity: row.available ? 1 : 0.48,
      }}
    >
      <View style={[ui.row, { gap: 10, alignItems: "flex-start" }]}>
        <Label mono muted size={15} style={{ width: 28 }}>
          {row.position ?? "—"}
        </Label>
        <View
          style={{
            borderLeftWidth: 3,
            borderLeftColor: teamColor(row.color, colors.secondaryText),
            paddingLeft: 10,
            flex: 1,
          }}
        >
          <Label
            mono
            size={17}
            style={{ color: row.selected ? brand.primary : colors.text }}
          >
            {row.code}
          </Label>
          <Label muted size={11}>
            {row.status}
          </Label>
        </View>
        <View style={{ alignItems: "flex-end", flexShrink: 1 }}>
          <Label mono size={17}>
            {row.gapLabel}
          </Label>
          <Label mono muted size={11}>
            {row.gapAge}
          </Label>
        </View>
      </View>
      <View
        style={[
          ui.row,
          { marginTop: 4, marginLeft: 38, gap: 8, flexWrap: "wrap" },
        ]}
      >
        <Label mono muted size={11}>
          LAST {row.lastLap}
        </Label>
        <Label mono muted size={11}>
          {row.tyreLap}
        </Label>
      </View>
    </Pressable>
  );
});

function intervalLabel({ gap, position }: DriverSnapshot): string {
  if (position === 1) return "Leader";
  const value = gap?.[2];
  return typeof value === "number" && Number.isFinite(value)
    ? `+${value.toFixed(3)}s`
    : typeof value === "string"
      ? value
      : "—";
}

/** The only part of Timing that follows the display clock. */
function TimingRows({ interval }: { interval: boolean }) {
  const { engine, state } = useReplay();
  const time = useReplayClock();
  const select = useCallback(
    (number: number) => {
      engine.selectDriver(number);
      selectionHaptic();
      router.navigate("/");
    },
    [engine],
  );
  // Core owns recorded rank ordering. Never derive rank from scene coordinates.
  return engine.standings(time).map((item) => {
    const { driver, gap } = item;
    return (
      <TimingRow
        key={driver.number}
        number={driver.number}
        position={item.position}
        code={driver.code ?? String(driver.number)}
        name={driver.name ?? "—"}
        color={driver.color}
        available={driver.available}
        status={
          !driver.available
            ? "Stationary / unavailable"
            : driver.parkedAfter !== undefined && time > driver.parkedAfter
              ? `No movement after ${formatClock(driver.parkedAfter)}`
              : (driver.name ?? "—")
        }
        selected={driver.number === state.selected}
        gapLabel={interval ? intervalLabel(item) : formatGap(gap, item.position)}
        gapAge={gap ? ageText(time - gap[0]) : "No gap event"}
        lastLap={lapTime(lastCompletedLap(driver, time)?.duration)}
        tyreLap={`${item.stint?.compound ?? "—"} · LAP ${item.lap?.number ?? "—"}`}
        onSelect={select}
      />
    );
  });
}

export function TimingScreen() {
  const { facts } = useReplay();
  const [interval, setInterval] = useState(false);
  return (
    <Screen>
      <Header title="Timing" compact />
      <ReplayTransport />
      <View style={{ marginTop: 16, gap: 8 }}>
        <View style={[ui.row, { gap: 12, flexWrap: "wrap" }]}>
          <Label size={22} style={{ fontWeight: "600" }}>
            Recorded order
          </Label>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Button selected={!interval} onPress={() => setInterval(false)}>
              Gap
            </Button>
            <Button selected={interval} onPress={() => setInterval(true)}>
              Interval
            </Button>
          </View>
        </View>
        <View style={ui.row}>
          <Label mono size={11} muted>
            POS / DRIVER
          </Label>
          <Label mono size={11} muted>
            {interval ? "TO CAR AHEAD" : "TO LEADER"}
          </Label>
        </View>
      </View>
      <TimingRows interval={interval} />
      <View style={ui.section}>
        <Label muted size={11}>
          {facts.total} drivers · select an eligible driver to view on Race
        </Label>
        <Label muted size={13}>
          Ranks and intervals are sparse recorded events, not inferred from the
          miniature. Their source ages can differ from telemetry. Last lap means
          the most recent lap completed before this cursor.
        </Label>
        {facts.unavailable.length ? (
          <Label muted size={11}>
            {facts.unavailable.join(" / ")} retain recorded rank history but have
            stationary streams in this window. This is not a DNF classification.
          </Label>
        ) : null}
      </View>
    </Screen>
  );
}
export default TimingScreen;
