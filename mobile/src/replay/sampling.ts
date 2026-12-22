import type { Driver, DriverSnapshot, IntervalEvent, Lap, ReplayDataset, RoutePosition, Series } from './models';

type TimedRow = readonly [number, ...unknown[]];
const timeAt = <T extends TimedRow>(rows: Series<T>, index: number) => rows.timeAt ? rows.timeAt(index) : rows.at(index)![0];
/** Index of the first row after `time`. */
export function upperBound<T extends TimedRow>(rows: Series<T>, time: number): number {
  let lo = 0, hi = rows.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (timeAt(rows, mid) <= time) lo = mid + 1; else hi = mid; }
  return lo;
}
export function asOf<T extends TimedRow>(rows: Series<T>, time: number): T | null {
  if (!Number.isFinite(time)) return null;
  const i = upperBound(rows, time); return i ? rows.at(i - 1)! : null;
}
/** Only route geometry interpolates. Telemetry, ranks and gaps always hold as-of. */
export function routeAt(rows: Series<readonly [number, number, ...number[]]>, time: number, maxGap = 3): RoutePosition | null {
  if (!Number.isFinite(time) || !Number.isFinite(maxGap) || maxGap < 0) return null;
  const index = upperBound(rows, time), a = index ? rows.at(index - 1) : undefined;
  if (!a || time - a[0] > maxGap) return null;
  const b = rows.at(index);
  if (!b || b[0] - a[0] > maxGap) return { phase: a[1], sampleTime: a[0], held: true };
  const f = Math.max(0, Math.min(1, (time - a[0]) / (b[0] - a[0])));
  let delta = b[1] - a[1]; if (delta > .5) delta -= 1; if (delta < -.5) delta += 1;
  return { phase: ((a[1] + delta * f) % 1 + 1) % 1, sampleTime: a[0], held: false };
}
export function lapAt(driver: Driver, time: number): Lap | null {
  if (!Number.isFinite(time)) return null;
  let latest: Lap | null = null;
  // Lap numbers aren't chronological around this race's red flag. Compare timestamps.
  for (const lap of driver.laps) if (lap.start !== null && lap.start <= time && (latest === null || lap.start > latest.start!)) latest = lap;
  return latest;
}
/**
 * The furthest lap a driver has started. Unlike `lapAt`, it cannot step back when timing
 * stamps an old lap at a red-flag restart, so it is the one to look a stint up by.
 */
export function lapReached(driver: Driver, time: number): number | null {
  let reached: number | null = null;
  for (const lap of driver.laps) if (lap.number !== null && lap.start !== null && lap.start <= time && lap.number > (reached ?? -1)) reached = lap.number;
  return reached;
}
export function lastCompletedLap(driver: Driver, time: number): Lap | null {
  if (!Number.isFinite(time)) return null;
  let latest: Lap | null = null, end = -Infinity;
  for (const lap of driver.laps) {
    if (lap.start === null || lap.duration === null) continue;
    const completion = lap.start + lap.duration;
    if (completion <= time && completion > end) { latest = lap; end = completion; }
  }
  return latest;
}
function valid(v: number | null, min: number, max: number): number | null {
  return v !== null && Number.isFinite(v) && v >= min && v <= max ? v : null;
}
export function snapshot(driver: Driver, time: number): DriverSnapshot {
  const sample = asOf(driver.telemetry, time), age = sample ? time - sample[0] : null;
  const usable = !!(driver.available && sample && age !== null && age <= 2);
  const lap = lapAt(driver, time), reached = lapReached(driver, time);
  let stint: DriverSnapshot['stint'] = null;
  if (reached !== null) for (const s of driver.stints) {
    if (s.lapStart !== null && s.lapEnd !== null && s.lapStart <= reached && s.lapEnd >= reached && (!stint || (s.number ?? -1) > (stint.number ?? -1))) stint = s;
  }
  return {
    driver, time, route: driver.available ? routeAt(driver.route, time) : null,
    sampleTime: sample?.[0] ?? null, age, usable,
    speed: usable ? valid(sample![1], 0, 400) : null,
    throttle: usable ? valid(sample![2], 0, 100) : null,
    brake: usable && (sample![3] === 0 || sample![3] === 1) ? sample![3] : null,
    gear: usable ? valid(sample![4], 0, 8) : null, rpm: usable ? valid(sample![5], 0, 20000) : null,
    position: asOf(driver.positions, time)?.[1] ?? null, gap: asOf(driver.intervals, time), lap, stint,
    tyreLaps: reached !== null && stint && stint.tyreAgeAtStart !== null ? stint.tyreAgeAtStart + reached - stint.lapStart! : null,
  };
}
export function snapshotDriver(data: ReplayDataset, driverNumber: number, time: number): DriverSnapshot | undefined {
  const driver = data.drivers.find(d => d.number === driverNumber); return driver ? snapshot(driver, time) : undefined;
}
export function standings(data: ReplayDataset, time: number): DriverSnapshot[] {
  return data.drivers.map(d => snapshot(d, time)).sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || a.driver.number - b.driver.number);
}
export function formatTime(t: number): string {
  if (!Number.isFinite(t) || t < 0) return '—';
  // Round first so 59.96 never renders 00:60.0.
  const tenths = Math.round(t * 10), hours = Math.floor(tenths / 36000), minutes = Math.floor(tenths / 600) % 60;
  return `${hours ? `${hours}:` : ''}${String(minutes).padStart(2, '0')}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
}
/** Whole-second replay clock for the transport; the scene remains live at display rate. */
export function formatClock(t: number): string {
  const value = formatTime(t);
  return value === '—' ? value : value.slice(0, -2);
}
export function formatGap(gap: IntervalEvent | null | undefined, position: number | null): string {
  if (position === 1) return 'Leader';
  if (!gap || gap[1] === null) return '—';
  return typeof gap[1] === 'number' ? (Number.isFinite(gap[1]) ? `+${gap[1].toFixed(3)}s` : '—') : gap[1];
}
