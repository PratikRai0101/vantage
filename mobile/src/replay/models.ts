export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };
export type JsonObject = { readonly [key: string]: JsonValue };
export type TelemetrySample = readonly [time: number, speed: number | null, throttle: number | null, brake: 0 | 1 | null, gear: number | null, rpm: number | null];
export type RouteSample = readonly [time: number, phase: number, ...projectionError: number[]];
/**
 * Time-ordered rows. A plain array is one; so is a columnar reader that only builds
 * a row when asked. `timeAt` lets a lookup search without building any.
 */
export type Series<T> = Readonly<{ length: number; at(index: number): T | undefined; timeAt?(index: number): number }>;
export type PositionEvent = readonly [time: number, position: number];
export type GapValue = number | string | null;
export type IntervalEvent = readonly [time: number, gapToLeader: GapValue, interval: GapValue];
export type Lap = Readonly<{ start: number | null; number: number | null; duration: number | null }>;
export type Stint = Readonly<{ number: number | null; lapStart: number | null; lapEnd: number | null; compound: string | null; tyreAgeAtStart: number | null }>;
/** Race control or the recorded field moving off. Never inferred from the scene. */
export type SessionEvent = Readonly<{ time: number; kind: 'start' | 'flag'; title: string; detail: string }>;
export type TimeSpan = readonly [start: number, end: number];
export type StreamCoverage = Readonly<{ count: number; inWindowCount: number; first: number | null; last: number | null; maxSampleGapSeconds?: number | null; gapsOver2Seconds?: number; leadingGapSeconds?: number; trailingGapSeconds?: number; distinctCoordinatesInWindow?: number; speedRangeInWindow?: readonly (number | null)[]; historySeeded?: boolean }>;
export type Driver = Readonly<{
  number: number; code: string | null; name: string | null; team: string | null; color: string | null;
  available: boolean; motionStatus: 'moving' | 'stationary_or_stale' | 'missing_location' | 'missing_telemetry'; unavailableReason: string | null;
  telemetry: Series<TelemetrySample>; route: Series<RouteSample>;
  positions: readonly PositionEvent[]; intervals: readonly IntervalEvent[]; laps: readonly Lap[]; stints: readonly Stint[];
  /** Recorded pit-lane visits, and the last movement of a car that stopped before the window ends. */
  pits?: readonly TimeSpan[]; parkedAfter?: number;
  coverage: Readonly<{ location: StreamCoverage; telemetry: StreamCoverage; positions: StreamCoverage; intervals: StreamCoverage }>;
  routeRepresentation?: string;
}>;
export type ReplayDataset = Readonly<{
  schemaVersion: 1; session: JsonObject;
  window: Readonly<{ start: string; end: string; duration: number; samplePaddingSeconds: number; eventPaddingSeconds: number; positionSeed: string }>;
  drivers: readonly Driver[];
  events?: readonly SessionEvent[]; suspensions?: readonly TimeSpan[];
  summary: Readonly<{ driverCount: number; availableDrivers: readonly number[]; unavailableDrivers: readonly number[]; rawCounts: Readonly<Record<string, number>>; sampleCounts: Readonly<Record<string, number>>; [key: string]: JsonValue }>;
  provenance: JsonObject; calibration: JsonObject;
}>;
export type TrackData = Readonly<{ model: string; coordinates: string; points: readonly (readonly [number, number, number])[]; lengths: readonly number[]; length: number; source: string }>;
export type CameraMode = 'overview' | 'follow' | 'battle';
export type ReplayState = Readonly<{
  time: number; playing: boolean; speed: number; selected: number; compare: number; camera: CameraMode;
  /** The rival a moment was opened for. Battle frames it instead of the nearest car; null follows the nearest. */
  rival: number | null;
}>;
export type RoutePosition = Readonly<{ phase: number; sampleTime: number; held: boolean }>;
export type DriverSnapshot = Readonly<{
  driver: Driver; time: number; route: RoutePosition | null; sampleTime: number | null;
  speed: number | null; throttle: number | null; brake: 0 | 1 | null; gear: number | null; rpm: number | null;
  position: number | null; gap: IntervalEvent | null; lap: Lap | null; stint: Stint | null;
  /** Laps completed on the current set, counting any it had when fitted. */
  tyreLaps: number | null; age: number | null; usable: boolean;
}>;
