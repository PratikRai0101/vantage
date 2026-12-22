import React, { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useReplay, useReplayClock } from "@/state/ReplayProvider";
import { useTheme } from "@/theme/ThemeContext";
import { formatClock, routeAt, type Driver } from "@/replay";
import { Button, Icon, Label, Rule, ui } from "./race-ui";
import { selectionHaptic } from "./haptics";
import { MomentTicks } from "./moments";
import { Sheet } from "./sheet";

/**
 * A plain rail with an elapsed fill and a distinct thumb. The native Expo slider
 * rendered its maximum track as the accent colour, so at 00:00 the rail looked
 * almost fully elapsed. Keeping the floor with the app also keeps the thumb and
 * the remaining track legible in both themes.
 */
function Scrubber({
  value,
  maximum,
  onChange,
}: {
  value: number;
  maximum: number;
  onChange: (value: number) => void;
}) {
  const { colors, brand } = useTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const width = useRef(0);
  const ratio =
    maximum > 0 ? Math.min(1, Math.max(0, value / maximum)) : 0;
  const progress = ratio * trackWidth;
  const thumb = Math.min(
    Math.max(progress, 7),
    Math.max(7, trackWidth - 7),
  );
  const seek = (locationX: number) => {
    if (width.current <= 0) return;
    const next =
      Math.round(
        Math.min(1, Math.max(0, locationX / width.current)) * maximum * 10,
      ) / 10;
    onChange(next);
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Replay time. Adjusting pauses replay"
      accessibilityValue={{
        min: 0,
        max: maximum,
        now: value,
        text: `${formatClock(value)} of ${formatClock(maximum)}`,
      }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => {
        const delta =
          event.nativeEvent.actionName === "increment" ? 5 : -5;
        onChange(Math.min(maximum, Math.max(0, value + delta)));
      }}
      onLayout={(event) => {
        width.current = event.nativeEvent.layout.width;
        setTrackWidth(event.nativeEvent.layout.width);
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => {
        selectionHaptic();
        seek(event.nativeEvent.locationX);
      }}
      onResponderMove={(event) => seek(event.nativeEvent.locationX)}
      style={{ height: 44, justifyContent: "center" }}
    >
      <MomentTicks width={trackWidth} />
      <View
        style={{
          height: 4,
          borderRadius: 2,
          backgroundColor: colors.separator,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            width: progress,
            height: "100%",
            backgroundColor: brand.primary,
          }}
        />
      </View>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 15,
          left: thumb - 7,
          width: 14,
          height: 14,
          borderRadius: 7,
          backgroundColor: brand.primary,
          borderWidth: 2.5,
          borderColor: colors.background,
        }}
      />
    </View>
  );
}
// Only this readout subscribes to the playback cursor, so transport ticks never
// re-render the screen, scene host or driver list above it.
function TransportClock() {
  const { engine, data } = useReplay();
  const time = useReplayClock();
  return (
    <View style={{ flex: 1 }}>
      <View style={[ui.row, { width: "100%", marginBottom: 2 }]}>
        <Label mono size={13}>
          {formatClock(time)}
        </Label>
        <Label mono muted size={11}>
          {formatClock(data.window.duration)}
        </Label>
      </View>
      <Scrubber
        value={time}
        maximum={data.window.duration}
        onChange={(value) => engine.seek(value)}
      />
    </View>
  );
}
function TransportStatus() {
  const { data, state } = useReplay();
  const time = useReplayClock();
  // Cars the map can place now; parked or unrecorded cars are not counted.
  const placed = data.drivers.filter(
    (d) => d.available && routeAt(d.route, time) !== null,
  ).length;
  const cursorDate = new Date(Date.parse(data.window.start) + time * 1000);
  const utc = Number.isFinite(cursorDate.getTime())
    ? cursorDate.toISOString().slice(11, 19)
    : "—";
  return (
    <View style={[ui.row, { gap: 8, flexWrap: "wrap", marginTop: 8 }]}>
      <Label mono size={11} muted>
        {utc} UTC
      </Label>
      <Label mono size={11} muted>
        {placed} on the map · {state.playing ? "PLAYING" : "PAUSED"}
      </Label>
    </View>
  );
}
const stepStyle = { flex: 1, paddingHorizontal: 2 };
function StepText({ children }: { children: string }) {
  return (
    <Label
      size={13}
      numberOfLines={1}
      adjustsFontSizeToFit
      style={{ fontWeight: "600" }}
    >
      {children}
    </Label>
  );
}
/** Steps leave a playing replay playing; only scrubbing pauses it. */
function ReplaySteps() {
  const { engine, state } = useReplay();
  const { colors } = useTheme();
  const time = useReplayClock();
  const restart = engine.restartAfter(time);
  const atStart = time <= 0;
  const step = (move: () => void) => () => {
    move();
    selectionHaptic();
  };
  return (
    <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
      <Button
        accessibilityLabel="Previous moment"
        disabled={atStart}
        onPress={step(() => {
          const moment = engine.previousMoment();
          if (moment) engine.jumpTo(moment, true);
          else engine.skipTo(0);
        })}
        style={stepStyle}
      >
        <Icon name="previous" color={colors.text} size={18} />
      </Button>
      {restart === undefined ? (
        <>
          <Button
            accessibilityLabel="Start of this lap, or the lap before"
            disabled={atStart}
            onPress={step(() => engine.skipTo(engine.previousLap() ?? 0))}
            style={stepStyle}
          >
            <StepText>−Lap</StepText>
          </Button>
          <Button
            accessibilityLabel="Back 10 seconds"
            disabled={atStart}
            onPress={step(() => engine.skipTo(engine.getTime() - 10))}
            style={stepStyle}
          >
            <StepText>−10s</StepText>
          </Button>
          <Button
            accessibilityLabel="Forward 10 seconds"
            disabled={time >= engine.data.window.duration}
            onPress={step(() => engine.skipTo(engine.getTime() + 10))}
            style={stepStyle}
          >
            <StepText>+10s</StepText>
          </Button>
          <Button
            accessibilityLabel="Next lap"
            disabled={engine.nextLap(time, state.selected) === undefined}
            onPress={step(() => {
              const lap = engine.nextLap();
              if (lap !== undefined) engine.skipTo(lap);
            })}
            style={stepStyle}
          >
            <StepText>+Lap</StepText>
          </Button>
        </>
      ) : (
        <Button
          accessibilityLabel={`Red flag. Skip to the restart at ${formatClock(restart)}`}
          onPress={step(() => engine.skipTo(restart))}
          style={{ flex: 4, paddingHorizontal: 8 }}
        >
          <StepText>{`Red flag · skip to ${formatClock(restart)}`}</StepText>
        </Button>
      )}
      <Button
        accessibilityLabel="Next moment"
        disabled={engine.nextMoment(time) === undefined}
        onPress={step(() => {
          const moment = engine.nextMoment();
          if (moment) engine.jumpTo(moment, true);
        })}
        style={stepStyle}
      >
        <Icon name="next" color={colors.text} size={18} />
      </Button>
    </View>
  );
}
export function ReplayTransport({ status = true }: { status?: boolean }) {
  const { engine, state } = useReplay();
  const { brand } = useTheme();
  const [speedOpen, setSpeedOpen] = useState(false);
  return (
    <View>
      <Rule />
      <View style={[ui.row, { gap: 12 }]}>
        <Button
          selected
          onPress={() => engine.playPause()}
          accessibilityLabel={state.playing ? "Pause replay" : "Play replay"}
          style={{ width: 48, height: 48, paddingHorizontal: 0 }}
        >
          <Icon
            name={state.playing ? "pause" : "play"}
            color={brand.onPrimary}
          />
        </Button>
        <TransportClock />
        <Button
          onPress={() => setSpeedOpen(true)}
          accessibilityLabel={`Playback speed ${state.speed} times. Change speed`}
        >{`${state.speed}×`}</Button>
      </View>
      <ReplaySteps />
      {status ? <TransportStatus /> : null}
      <Sheet
        title="Replay speed"
        visible={speedOpen}
        close={() => setSpeedOpen(false)}
      >
        {[0.25, 0.5, 1, 2, 4, 8, 16].map((speed) => (
          <Button
            key={speed}
            selected={state.speed === speed}
            onPress={() => {
              engine.setSpeed(speed);
              setSpeedOpen(false);
            }}
            style={{ marginBottom: 8 }}
          >{`${speed}×`}</Button>
        ))}
      </Sheet>
    </View>
  );
}
export function DriverChooser({ compare = false }: { compare?: boolean }) {
  const { data, state, engine, facts } = useReplay();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const current = data.drivers.find(
    (d) => d.number === (compare ? state.compare : state.selected),
  );
  const choose = (driver: Driver) => {
    if (compare) engine.setCompare(driver.number);
    else engine.selectDriver(driver.number);
    selectionHaptic();
    setOpen(false);
  };
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${compare ? "Comparison" : "Selected"} driver ${current?.name ?? "unavailable"}. Choose driver`}
        onPress={() => setOpen(true)}
        style={[
          ui.row,
          {
            gap: 12,
            minHeight: 44,
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 12,
            backgroundColor: colors.secondaryBackground,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Label muted size={11}>
            {compare ? "COMPARE WITH" : "SELECTED DRIVER"}
          </Label>
          <Label mono size={15}>
            {current?.code ?? "—"} · {current?.name ?? "Choose driver"}
          </Label>
        </View>
        <Icon name="chevron" color={colors.secondaryText} />
      </Pressable>
      <Sheet
        title={compare ? "Compare driver" : "Choose driver"}
        visible={open}
        close={() => setOpen(false)}
      >
        <Label muted size={13} style={{ marginBottom: 16 }}>
          {facts.total} recorded streams · {facts.moving} eligible for movement.
          Stationary streams are not retirement classifications.
        </Label>
        {data.drivers.map((driver) => {
          const self = compare && driver.number === state.selected;
          const disabled = !driver.available || self;
          return (
            <Pressable
              key={driver.number}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityState={{
                disabled,
                selected: driver.number === current?.number,
              }}
              accessibilityLabel={`${driver.name}, ${self ? "already selected" : driver.available ? "available" : "stationary stream, unavailable"}`}
              onPress={() => choose(driver)}
              style={{
                minHeight: 64,
                paddingVertical: 12,
                borderBottomWidth: 0.5,
                borderBottomColor: colors.separator,
                opacity: disabled ? 0.5 : 1,
              }}
            >
              <Label
                mono
                style={{
                  color:
                    driver.number === current?.number
                      ? colors.link
                      : colors.text,
                }}
              >
                {driver.code} · {driver.name}
              </Label>
              <Label muted size={11}>
                {self
                  ? "Already selected"
                  : driver.available
                    ? driver.team
                    : "Stationary / unavailable for movement"}
              </Label>
            </Pressable>
          );
        })}
      </Sheet>
    </View>
  );
}
