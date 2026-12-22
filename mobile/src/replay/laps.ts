import type { Driver, Lap, ReplayDataset } from './models';
import { routeAt, upperBound } from './sampling';

/** Samples further apart than this do not describe the track between them (as in routeAt). */
const MAX_GAP = 3;
const wrap = (delta: number) => delta - Math.round(delta);

/**
 * Where the start/finish line sits on the illustrative centreline, from the recorded
 * lap starts themselves: every driver's lap begins at the same place.
 */
export function startLinePhase(data: ReplayDataset): number | null {
  const phases = data.drivers.flatMap(d => d.laps.flatMap(lap => {
    const route = lap.start === null ? null : routeAt(d.route, lap.start);
    return route && !route.held ? route.phase : [];
  }));
  if (!phases.length) return null;
  const offsets = phases.map(phase => wrap(phase - phases[0])).sort((a, b) => a - b);
  return ((phases[0] + offsets[offsets.length >> 1]) % 1 + 1) % 1;
}

export type LapTrace = Readonly<{ start: number; end: number; times: readonly number[]; distance: readonly number[] }>;

/** One recorded lap as fraction-of-lap travelled, or null where the route cannot support it. */
export function lapTrace(driver: Driver, lap: Lap | null | undefined, line: number | null): LapTrace | null {
  if (!lap || lap.start === null || lap.duration === null || lap.duration <= 0 || line === null) return null;
  const start = lap.start, end = start + lap.duration;
  const times: number[] = [], distance: number[] = [];
  let previous = 0, furthest = -Infinity;
  for (let i = upperBound(driver.route, start - 1e-9); i < driver.route.length; i++) {
    const [time, phase] = driver.route.at(i)!;
    if (time > end) break;
    if (times.length) {
      if (time - times[times.length - 1] > MAX_GAP) return null;
      previous += wrap(phase - line - previous);
    } else {
      previous = wrap(phase - line);
      // Data that begins mid-lap cannot be before the line.
      if (previous < 0 && time - start > 1) previous += 1;
    }
    // GPS jitter must not make a car travel backwards.
    furthest = Math.max(furthest, previous);
    times.push(time); distance.push(furthest);
  }
  return times.length > 1 && furthest <= 1.1 ? { start, end, times, distance } : null;
}
function interpolate(from: readonly number[], to: readonly number[], value: number): number | null {
  if (!Number.isFinite(value) || value < from[0] || value > from[from.length - 1]) return null;
  let lo = 0, hi = from.length - 1;
  while (lo + 1 < hi) { const mid = (lo + hi) >>> 1; if (from[mid] <= value) lo = mid; else hi = mid; }
  const span = from[hi] - from[lo];
  return to[lo] + (span > 0 ? (value - from[lo]) / span : 0) * (to[hi] - to[lo]);
}
export const distanceAt = (trace: LapTrace, time: number) => interpolate(trace.times, trace.distance, time);
export const timeAtDistance = (trace: LapTrace, distance: number) => interpolate(trace.distance, trace.times, distance);
