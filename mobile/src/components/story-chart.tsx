import React, { memo, useMemo, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
import { useReplay, useReplayClock } from "@/state/ReplayProvider";
import { useTheme } from "@/theme/ThemeContext";
import {
  lapsAt,
  nearestLine,
  pitStops,
  timeAtLaps,
  type RaceStory,
  type StoryLine,
} from "@/replay";
import { Label, MetricRow, ui } from "./race-ui";
import { stopsText, teamColor } from "./replay-format";
import { legible, traceColors } from "./trace-colors";
import { useSidewaysTouch } from "./use-sideways-touch";

const ROW = 17;
const LEFT = 24;
const RIGHT = 34;
const TEXT = 11;

type Scale = Readonly<{
  width: number;
  height: number;
  laps: number;
  x: (lap: number) => number;
  y: (position: number) => number;
}>;
const path = (line: StoryLine, { x, y }: Scale) =>
  line.points
    .map(
      ([lap, position], i) =>
        `${i ? "L" : "M"}${x(lap).toFixed(1)},${y(position).toFixed(1)}`,
    )
    .join("");

/** Everything the display clock does not move. */
const Field = memo(function Field({
  story,
  scale,
  selected,
  compare,
  stoppages,
}: {
  story: RaceStory;
  scale: Scale;
  selected: number;
  compare: number;
  stoppages: readonly (readonly [number, number])[];
}) {
  const { colors } = useTheme();
  const { x, y, width, height, laps } = scale;
  const paths = useMemo(
    () => story.lines.map((line) => path(line, scale)),
    [story, scale],
  );
  const find = (number: number) =>
    story.lines.findIndex((line) => line.driver.number === number);
  const first = find(selected);
  const second = find(compare);
  const [firstColor, secondColor] = traceColors(
    story.lines[first]?.driver.color,
    story.lines[second]?.driver.color,
    colors.background,
    colors.text,
  );
  const lead = [
    { index: second, color: secondColor, thickness: 2, dash: "5 3" },
    { index: first, color: firstColor, thickness: 3, dash: undefined },
  ].filter(({ index }) => index >= 0);
  return (
    <>
      <Svg
        width={width}
        height={height}
        style={{ position: "absolute" }}
        accessible={false}
      >
        {stoppages.map(([from, to]) => (
          <Rect
            key={from}
            x={x(from)}
            y={0}
            width={Math.max(2, x(to) - x(from))}
            height={height}
            fill={colors.secondaryBackground}
          />
        ))}
        {[1, 5, 10, 15, 20].map((position) => (
          <Line
            key={position}
            x1={x(0)}
            x2={x(laps)}
            y1={y(position)}
            y2={y(position)}
            stroke={colors.separator}
            strokeWidth={0.5}
          />
        ))}
        {story.lines.map((line, i) =>
          i === first || i === second ? null : (
            <Path
              key={line.driver.number}
              d={paths[i]}
              fill="none"
              stroke={legible(
                teamColor(line.driver.color, colors.text),
                colors.background,
                colors.text,
              )}
              strokeOpacity={0.35}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          ),
        )}
        {lead.map(({ index, color, thickness, dash }) => (
          <React.Fragment key={index}>
            <Path
              d={paths[index]}
              fill="none"
              stroke={colors.background}
              strokeWidth={thickness + 3}
              strokeLinejoin="round"
            />
            <Path
              d={paths[index]}
              fill="none"
              stroke={color}
              strokeWidth={thickness}
              strokeDasharray={dash}
              strokeLinejoin="round"
            />
            {story.lines[index].stops.map(([lap, position]) => (
              <Circle
                key={lap}
                cx={x(lap)}
                cy={y(position)}
                r={4}
                fill={colors.background}
                stroke={color}
                strokeWidth={2}
              />
            ))}
          </React.Fragment>
        ))}
      </Svg>
      {[1, 5, 10, 15, 20].map((position) => (
        <Label
          key={position}
          mono
          muted
          size={TEXT}
          style={{ position: "absolute", left: 0, top: y(position) - 7 }}
        >
          {position}
        </Label>
      ))}
      {story.lines.map((line, i) => (
        <Label
          key={line.driver.number}
          mono
          muted={i !== first && i !== second}
          size={TEXT}
          style={{
            position: "absolute",
            right: 0,
            top: y(line.final) - 7,
            ...(i === first
              ? { color: firstColor, fontWeight: "600" as const }
              : i === second
                ? { color: secondColor }
                : // The car was no longer running at the flag.
                  line.driver.parkedAfter !== undefined
                  ? { opacity: 0.5 }
                  : null),
          }}
        >
          {line.driver.code ?? line.driver.number}
        </Label>
      ))}
    </>
  );
});

function Cursor({ story, scale }: { story: RaceStory; scale: Scale }) {
  const { colors } = useTheme();
  const time = useReplayClock();
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        height: scale.height,
        left: scale.x(lapsAt(story.times, time)) - 0.5,
        width: 1,
        backgroundColor: colors.text,
      }}
    />
  );
}

function Standing({ line }: { line: StoryLine | undefined }) {
  const { engine, data } = useReplay();
  const time = useReplayClock();
  if (!line) return null;
  const now = engine.driverSnapshot(line.driver.number, time)?.position;
  const stops = stopsText(
    pitStops(data, line.driver, time)?.length ?? null,
  );
  return (
    <MetricRow
      title={line.driver.name ?? line.driver.code ?? "—"}
      value={`P${now ?? "—"}`}
      secondary={`STARTED P${line.points[0][1]}${stops ? ` · ${stops}` : ""}`}
    />
  );
}

/** Recorded positions across the whole race. Tap a line to go there with that driver. */
export function StoryChart({ story }: { story: RaceStory }) {
  const { engine, state, data } = useReplay();
  const [width, setWidth] = useState(0);
  const laps = story.times.length - 1;
  const rows = story.lines.length;
  const scale = useMemo<Scale>(
    () => ({
      width,
      height: rows * ROW,
      laps,
      x: (lap) => LEFT + (lap / laps) * Math.max(0, width - LEFT - RIGHT),
      y: (position) => (position - 0.5) * ROW,
    }),
    [width, rows, laps],
  );
  const stoppages = useMemo(
    () =>
      (data.suspensions ?? []).map(
        ([from, to]) =>
          [lapsAt(story.times, from), lapsAt(story.times, to)] as const,
      ),
    [data, story],
  );
  const lapAtX = (x: number) =>
    Math.max(
      0,
      Math.min(laps, ((x - LEFT) / Math.max(1, width - LEFT - RIGHT)) * laps),
    );
  const seek = (lap: number) => engine.seek(timeAtLaps(story.times, lap));
  const touch = useSidewaysTouch(
    (x) => seek(lapAtX(x)),
    (x, y) => {
      const lap = lapAtX(x);
      const line = nearestLine(story, lap, y / ROW + 0.5);
      if (line) engine.selectDriver(line.driver.number);
      seek(lap);
    },
  );
  const find = (number: number) =>
    story.lines.find((line) => line.driver.number === number);
  const selected = find(state.selected);
  return (
    <View style={{ gap: 8 }}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Recorded position of ${rows} drivers over ${laps} laps. ${selected?.driver.name ?? "No driver"} selected. Adjusting moves one lap and pauses replay`}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) =>
          seek(
            lapsAt(story.times, engine.getTime()) +
              (event.nativeEvent.actionName === "increment" ? 1 : -1),
          )
        }
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={{ height: scale.height }}
        {...touch}
      >
        {width > 0 ? (
          <View pointerEvents="none" style={{ height: scale.height }}>
            <Field
              story={story}
              scale={scale}
              selected={state.selected}
              compare={state.compare}
              stoppages={stoppages}
            />
            <Cursor story={story} scale={scale} />
          </View>
        ) : null}
      </View>
      <View style={[ui.row, { paddingLeft: LEFT, paddingRight: RIGHT }]}>
        {["Start", `Lap ${Math.round(laps / 2)}`, `Lap ${laps}`].map((tick) => (
          <Label key={tick} mono muted size={TEXT}>
            {tick}
          </Label>
        ))}
      </View>
      <Standing line={selected} />
      <Standing line={find(state.compare)} />
    </View>
  );
}
