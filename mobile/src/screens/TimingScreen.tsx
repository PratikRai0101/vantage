import React, { memo, useCallback, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { useReplay, useReplayClock } from "@/state/ReplayProvider";
import { useTheme } from "@/theme/ThemeContext";
import {
  formatClock,
  formatGap,
  inPit,
  lastCompletedLap,
  pitStops,
  raceStory,
  type DriverSnapshot,
} from "@/replay";
import { Button, Label, Screen, ui } from "@/components/race-ui";
import { Header } from "@/components/header";
import { selectionHaptic } from "@/components/haptics";
import { ReplayTransport } from "@/components/replay-controls";
import { StoryChart } from "@/components/story-chart";
import {
  ageText,
  lapTime,
  stopsText,
  teamColor,
  tyreText,
} from "@/components/replay-format";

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
  laps: string;
  tyres: string;
  pitting: boolean;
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
      accessibilityLabel={`Position ${row.position ?? "unknown"}, ${row.name}, ${row.gapLabel}, ${row.pitting ? "in the pit lane, " : ""}tyres ${row.tyres}${row.available ? ". View on Race" : ". Stationary stream, unavailable for selection"}`}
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
          {row.pitting ? (
            <Label
              size={11}
              style={{ color: brand.primary, fontWeight: "600" }}
            >
              In the pit lane
            </Label>
          ) : (
            <Label muted size={11}>
              {row.status}
            </Label>
          )}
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
          {row.laps}
        </Label>
        <Label mono muted size={11}>
          {row.tyres}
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
  const { engine, state, data } = useReplay();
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
    const pitting = inPit(driver, time);
    // The row already says it is stopping; a count would be one behind.
    const stops = pitting
      ? null
      : stopsText(pitStops(data, driver, time)?.length ?? null);
    const tyres = tyreText(item.stint?.compound, item.tyreLaps);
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
        laps={`LAP ${item.lap?.number ?? "—"} · LAST ${lapTime(lastCompletedLap(driver, time)?.duration)}`}
        tyres={stops ? `${tyres} · ${stops}` : tyres}
        pitting={pitting}
        onSelect={select}
      />
    );
  });
}

type TimingView = "gap" | "interval" | "story";

export function TimingScreen() {
  const { facts, data } = useReplay();
  const [chosen, setView] = useState<TimingView>("gap");
  const story = useMemo(() => raceStory(data), [data]);
  // Switching to a recording with no story falls back to the table.
  const view = chosen === "story" && !story ? "gap" : chosen;
  return (
    <Screen>
      <Header title="Timing" compact />
      <ReplayTransport />
      <View style={{ marginTop: 16, gap: 8 }}>
        <View style={[ui.row, { gap: 12, flexWrap: "wrap" }]}>
          <Label size={22} style={{ fontWeight: "600" }}>
            Order
          </Label>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Button selected={view === "gap"} onPress={() => setView("gap")}>
              Gap
            </Button>
            <Button
              selected={view === "interval"}
              onPress={() => setView("interval")}
            >
              Interval
            </Button>
            {story ? (
              <Button
                selected={view === "story"}
                onPress={() => setView("story")}
                accessibilityLabel="Race story, positions lap by lap"
              >
                Story
              </Button>
            ) : null}
          </View>
        </View>
        <View style={ui.row}>
          <Label mono size={11} muted>
            POS / DRIVER
          </Label>
          <Label mono size={11} muted>
            {view === "story"
              ? "POSITION BY LAP"
              : view === "interval"
                ? "TO CAR AHEAD"
                : "TO LEADER"}
          </Label>
        </View>
      </View>
      {view === "story" && story ? (
        <View style={{ marginTop: 12 }}>
          <StoryChart story={story} />
        </View>
      ) : (
        <TimingRows interval={view === "interval"} />
      )}
      <View style={ui.section}>
        {view === "story" ? (
          <Label muted size={13}>
            Tap a line to go to that lap with that driver, or drag sideways to
            move the replay. Rings are recorded pit stops, the shaded band is the
            red-flag stoppage, and a line ends where the car stopped moving.
            Positions are sampled once a lap.
          </Label>
        ) : null}
        <Label muted size={11}>
          {facts.total} drivers · select an eligible driver to view on Race
        </Label>
        <Label muted size={13}>
          Ranks and intervals are sparse recorded events, not inferred from the
          miniature. Their source ages can differ from telemetry. Last lap means
          the most recent lap completed before this cursor. Tyre laps include any
          the set had when it was fitted; waiting in the pit lane under a red flag
          is not counted as a stop.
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
