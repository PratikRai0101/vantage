import React, { useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Svg, { Line, Path } from "react-native-svg";
import type { Driver } from "@/replay";
import { useTheme } from "@/theme/ThemeContext";
import { Label, ui } from "./race-ui";
import { selectionHaptic } from "./haptics";
import { traceColors } from "./trace-colors";
import { CHANNELS, tracePath } from "./trace-path";

/** One driver's recorded span and how its times fall on the shared axis. */
export type TraceSource = Readonly<{
  driver: Driver | undefined;
  from: number;
  to: number;
  project: (time: number) => number | null;
}>;

/** Paths only change with the pair or the span; the cursor never rebuilds them. */
function useTracePaths(source: TraceSource | null, width: number) {
  return useMemo(
    () =>
      CHANNELS.map((channel) =>
        source
          ? tracePath(
              source.driver,
              channel,
              source.from,
              source.to,
              source.project,
              width,
            )
          : "",
      ),
    [source, width],
  );
}

export function TelemetryChart({
  first,
  second,
  firstDriver,
  secondDriver,
  cursor,
  ticks,
  label,
  onScrub,
  onNudge,
}: {
  first: TraceSource | null;
  second: TraceSource | null;
  firstDriver: Driver | undefined;
  secondDriver: Driver | undefined;
  /** Share of the axis, or null when the cursor is not on it. */
  cursor: number | null;
  ticks: readonly [string, string, string];
  label: string;
  onScrub: (share: number) => void;
  onNudge: (direction: 1 | -1) => void;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const measured = useRef(0);
  const pathsA = useTracePaths(first, width);
  const pathsB = useTracePaths(second, width);
  const [firstColor, secondColor] = traceColors(
    firstDriver?.color,
    secondDriver?.color,
    colors.background,
    colors.text,
  );
  const scrub = (x: number) => {
    if (measured.current > 0)
      onScrub(Math.max(0, Math.min(1, x / measured.current)));
  };
  const touch = useRef({ x: 0, y: 0, scrubbing: false });
  return (
    <View style={{ gap: 12 }}>
      <View style={[ui.row, { justifyContent: "flex-start", gap: 16 }]}>
        <Label mono size={13} style={{ color: firstColor }}>
          ━ {firstDriver?.code ?? "—"}
        </Label>
        <Label mono size={13} style={{ color: secondColor }}>
          ┄ {secondDriver?.code ?? "—"}
        </Label>
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) =>
          onNudge(event.nativeEvent.actionName === "increment" ? 1 : -1)
        }
        onLayout={(event) => {
          measured.current = event.nativeEvent.layout.width;
          setWidth(event.nativeEvent.layout.width);
        }}
        // The chart fills most of the screen, so touching it must still scroll the
        // page. Hold the touch until it moves: sideways scrubs, anything else is
        // handed back to the scroll view.
        onStartShouldSetResponder={() => true}
        onResponderGrant={(event) => {
          touch.current = {
            x: event.nativeEvent.pageX,
            y: event.nativeEvent.pageY,
            scrubbing: false,
          };
        }}
        onResponderTerminationRequest={() => !touch.current.scrubbing}
        onResponderMove={(event) => {
          const { pageX, pageY, locationX } = event.nativeEvent;
          if (!touch.current.scrubbing) {
            const dx = Math.abs(pageX - touch.current.x);
            const dy = Math.abs(pageY - touch.current.y);
            if (dx < 6 || dx < dy * 1.5) return;
            touch.current.scrubbing = true;
            selectionHaptic();
          }
          scrub(locationX);
        }}
        style={{ gap: 10 }}
      >
        {CHANNELS.map((channel, index) => (
          <View key={channel.key} pointerEvents="none">
            <Label mono muted size={11} style={{ marginBottom: 4 }}>
              {channel.title}
            </Label>
            <View style={{ height: channel.height }}>
              <Svg
                width="100%"
                height={channel.height}
                style={{ overflow: "visible" }}
                accessible={false}
              >
                {[0, channel.height].map((y) => (
                  <Line
                    key={`edge-${y}`}
                    x1={0}
                    x2={width}
                    y1={y}
                    y2={y}
                    stroke={colors.separator}
                    strokeWidth={0.7}
                  />
                ))}
                {channel.marks.map((mark) => {
                  const y = (1 - mark / channel.maximum) * channel.height;
                  return (
                    <Line
                      key={`mark-${mark}`}
                      x1={0}
                      x2={width}
                      y1={y}
                      y2={y}
                      stroke={colors.separator}
                      strokeWidth={0.5}
                      strokeDasharray="2 4"
                    />
                  );
                })}
                <Path
                  d={pathsB[index]}
                  fill="none"
                  stroke={secondColor}
                  strokeWidth={1.5}
                  strokeDasharray="5 3"
                />
                <Path
                  d={pathsA[index]}
                  fill="none"
                  stroke={firstColor}
                  strokeWidth={2}
                />
              </Svg>
            </View>
          </View>
        ))}
        {cursor === null ? null : (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 18,
              bottom: 0,
              left: cursor * width - 0.5,
              width: 1,
              backgroundColor: colors.text,
            }}
          />
        )}
      </View>
      <View style={ui.row}>
        {ticks.map((tick) => (
          <Label key={tick} mono muted size={11}>
            {tick}
          </Label>
        ))}
      </View>
    </View>
  );
}
