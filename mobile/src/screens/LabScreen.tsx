import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { useReplay, useReplayClock } from "@/state/ReplayProvider";
import {
  distanceAt,
  formatClock,
  lapAt,
  lapTrace,
  startLinePhase,
  timeAtDistance,
} from "@/replay";
import {
  Button,
  Label,
  MetricRow,
  Rule,
  Screen,
  ui,
} from "@/components/race-ui";
import { DriverChooser, ReplayTransport } from "@/components/replay-controls";
import { Header } from "@/components/header";
import { TelemetryChart, type TraceSource } from "@/components/telemetry-chart";
import { ageText, brakeText, numberText } from "@/components/replay-format";

type Mode = "time" | "lap";
/** Long recordings page through windows this wide, so traces rebuild only at a boundary. */
const WINDOW_SECONDS = 120;
const percent = (share: number) => `${Math.round(share * 100)}%`;

function Readout({
  time,
  compareTime,
  heading,
}: {
  time: number;
  compareTime: number | null;
  heading: string;
}) {
  const { engine, state } = useReplay();
  const selected = engine.driverSnapshot(state.selected, time);
  const compare =
    compareTime === null
      ? undefined
      : engine.driverSnapshot(state.compare, compareTime);
  const firstCode = selected?.driver.code ?? "—";
  const secondCode =
    compare?.driver.code ??
    engine.data.drivers.find((d) => d.number === state.compare)?.code ??
    "—";
  return (
    <>
      <Rule />
      <Label mono muted size={11}>
        {heading}
      </Label>
      <MetricRow
        title="Speed"
        value={`${firstCode}  ${numberText(selected?.speed, " km/h")}`}
        secondary={`${secondCode}  ${numberText(compare?.speed, " km/h")}`}
      />
      <MetricRow
        title="Throttle"
        value={`${firstCode}  ${numberText(selected?.throttle, "%")}`}
        secondary={`${secondCode}  ${numberText(compare?.throttle, "%")}`}
      />
      <MetricRow
        title="Brake · binary"
        value={`${firstCode}  ${brakeText(selected?.brake ?? null)}`}
        secondary={`${secondCode}  ${brakeText(compare?.brake ?? null)}`}
      />
      <MetricRow
        title="Gear"
        value={`${firstCode}  ${numberText(selected?.gear)}`}
        secondary={`${secondCode}  ${numberText(compare?.gear)}`}
      />
      <MetricRow
        title="Engine"
        value={`${firstCode}  ${numberText(selected?.rpm, " rpm")}`}
        secondary={`${secondCode}  ${numberText(compare?.rpm, " rpm")}`}
      />
      <View style={{ marginTop: 24, gap: 12 }}>
        <Label mono muted size={11}>
          {firstCode} source · {ageText(selected?.age)}
          {selected?.usable ? "" : " · unavailable"}
        </Label>
        <Label mono muted size={11}>
          {secondCode} source · {ageText(compare?.age)}
          {compare?.usable ? "" : " · unavailable"}
        </Label>
      </View>
    </>
  );
}

/** The cursor and readout follow the display clock; the traces only follow the span. */
function LabTime() {
  const { engine, state, data } = useReplay();
  const time = useReplayClock();
  const { duration } = data.window;
  const page = Math.min(
    Math.floor(time / WINDOW_SECONDS),
    Math.max(0, Math.ceil(duration / WINDOW_SECONDS) - 1),
  );
  const from = page * WINDOW_SECONDS;
  const to = Math.min(duration, from + WINDOW_SECONDS);
  const firstDriver = data.drivers.find((d) => d.number === state.selected);
  const secondDriver = data.drivers.find((d) => d.number === state.compare);
  const project = useMemo(
    () => (t: number) => (t - from) / (to - from),
    [from, to],
  );
  const first = useMemo<TraceSource>(
    () => ({ driver: firstDriver, from, to, project }),
    [firstDriver, from, to, project],
  );
  const second = useMemo<TraceSource>(
    () => ({ driver: secondDriver, from, to, project }),
    [secondDriver, from, to, project],
  );
  return (
    <>
      <TelemetryChart
        first={first}
        second={second}
        firstDriver={firstDriver}
        secondDriver={secondDriver}
        cursor={(time - from) / (to - from)}
        ticks={[
          formatClock(from),
          formatClock((from + to) / 2),
          formatClock(to),
        ]}
        label={`Recorded telemetry for ${firstDriver?.name} and ${secondDriver?.name}, ${formatClock(from)} to ${formatClock(to)}. Cursor ${formatClock(time)}. Adjusting pauses replay`}
        onScrub={(share) => engine.seek(from + share * (to - from))}
        onNudge={(direction) => engine.seek(time + direction * 5)}
      />
      <Readout
        time={time}
        compareTime={time}
        heading={`AT CURSOR · ${formatClock(time)}`}
      />
    </>
  );
}

function LabLap() {
  const { engine, state, data } = useReplay();
  const time = useReplayClock();
  const line = useMemo(() => startLinePhase(data), [data]);
  const firstDriver = data.drivers.find((d) => d.number === state.selected);
  const secondDriver = data.drivers.find((d) => d.number === state.compare);
  const lap = firstDriver ? lapAt(firstDriver, time) : null;
  const otherLap =
    lap?.number == null
      ? null
      : secondDriver?.laps.find(
          (l) =>
            l.number === lap.number && l.start !== null && l.duration !== null,
        );
  const traceA = useMemo(
    () => (firstDriver ? lapTrace(firstDriver, lap, line) : null),
    [firstDriver, lap, line],
  );
  const traceB = useMemo(
    () => (secondDriver ? lapTrace(secondDriver, otherLap, line) : null),
    [secondDriver, otherLap, line],
  );
  const first = useMemo<TraceSource | null>(
    () =>
      traceA && {
        driver: firstDriver,
        from: traceA.times[0],
        to: traceA.times[traceA.times.length - 1],
        project: (t) => distanceAt(traceA, t),
      },
    [traceA, firstDriver],
  );
  const second = useMemo<TraceSource | null>(
    () =>
      traceB && {
        driver: secondDriver,
        from: traceB.times[0],
        to: traceB.times[traceB.times.length - 1],
        project: (t) => distanceAt(traceB, t),
      },
    [traceB, secondDriver],
  );
  const here = traceA ? distanceAt(traceA, time) : null;
  const seek = (share: number) => {
    if (!traceA) return;
    // The last reachable point of the lap still belongs to it.
    const at = timeAtDistance(
      traceA,
      Math.max(
        traceA.distance[0],
        Math.min(share, traceA.distance[traceA.distance.length - 1] - 0.001),
      ),
    );
    if (at !== null) engine.seek(at);
  };
  if (!traceA)
    return (
      <View style={[ui.section, { minHeight: 160 }]}>
        <Label>
          {firstDriver?.code ?? "—"} has no complete recorded lap at{" "}
          {formatClock(time)}.
        </Label>
        <Label muted size={13}>
          Move the cursor to a lap with a recorded start and time, or compare by
          time.
        </Label>
      </View>
    );
  const compareTime =
    traceB && here !== null ? timeAtDistance(traceB, here) : null;
  return (
    <>
      <Label mono muted size={11} style={{ marginBottom: 8 }}>
        LAP {lap?.number ?? "—"} · SAME PLACE ON TRACK
        {traceB
          ? ""
          : ` · NO MATCHING LAP FOR ${secondDriver?.code ?? "—"}`}
      </Label>
      <TelemetryChart
        first={first}
        second={second}
        firstDriver={firstDriver}
        secondDriver={secondDriver}
        cursor={here === null ? null : Math.max(0, Math.min(1, here))}
        ticks={["Start line", "Half lap", "Finish"]}
        label={`Lap ${lap?.number ?? "unknown"} telemetry for ${firstDriver?.name} and ${secondDriver?.name} by distance. ${here === null ? "" : `Cursor ${percent(here)} of the lap.`} Adjusting pauses replay`}
        onScrub={seek}
        onNudge={(direction) => seek((here ?? 0) + direction * 0.02)}
      />
      <Readout
        time={time}
        compareTime={compareTime}
        heading={
          here === null
            ? "AT CURSOR"
            : `AT ${percent(Math.max(0, Math.min(1, here)))} OF LAP ${lap?.number ?? "—"}`
        }
      />
    </>
  );
}

export function LabScreen() {
  const [mode, setMode] = useState<Mode>("time");
  const { data, state, facts } = useReplay();
  const code = (number: number) =>
    data.drivers.find((d) => d.number === number)?.code ?? "—";
  return (
    <Screen>
      <Header title="Telemetry" subtitle="Lab · Japanese Grand Prix" compact />
      <View style={[ui.row, { gap: 12, flexWrap: "wrap" }]}>
        <Label size={22} style={{ fontWeight: "600" }}>
          {code(state.selected)} vs {code(state.compare)}
        </Label>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Button selected={mode === "time"} onPress={() => setMode("time")}>
            Time
          </Button>
          <Button selected={mode === "lap"} onPress={() => setMode("lap")}>
            Lap
          </Button>
        </View>
      </View>
      <ReplayTransport />
      <View style={{ marginTop: 12, gap: 8 }}>
        <DriverChooser />
        <DriverChooser compare />
      </View>
      <View style={{ marginTop: 16 }}>
        {mode === "lap" ? <LabLap /> : <LabTime />}
      </View>
      <View style={{ marginTop: 12, gap: 12 }}>
        <Label muted size={13}>
          {mode === "lap"
            ? "Both drivers' same-numbered lap, lined up by where the car was on track. Distance comes from approximate recorded GPS; the two laps may have been driven at different times."
            : "Both drivers at the same moment. Readouts hold the latest recorded sample at or before the shared replay cursor."}{" "}
          Drag sideways across the traces to move the replay. Telemetry older than 2
          seconds is left blank.
        </Label>
        <Label muted size={11}>
          Historical OpenF1 session {facts.sessionKey}. Brake is On/Off, not pressure. No
          fuel, battery or connected strategy estimate is provided.
        </Label>
      </View>
    </Screen>
  );
}
export default LabScreen;
