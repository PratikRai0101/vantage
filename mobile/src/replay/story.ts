import type { Driver, ReplayDataset } from './models';
import { asOf } from './sampling';
import { pitStops } from './strategy';

/** A place on the chart: how many race laps in, and the recorded position there. */
export type StoryPoint = readonly [lap: number, position: number];
export type StoryLine = Readonly<{
  driver: Driver;
  points: readonly StoryPoint[];
  /** Where each recorded stop began. Empty when the recording has no pit data. */
  stops: readonly StoryPoint[];
  /** Last recorded position, which a parked car keeps after its line ends. */
  final: number;
}>;
/** `times[n]` is when the first car finished lap n; `times[0]` is the start of the recording. */
export type RaceStory = Readonly<{ times: readonly number[]; lines: readonly StoryLine[] }>;

/** A shorter recording has no story worth a chart: ranks barely move in a couple of laps. */
const MIN_LAPS = 5;

/** When each race lap ended, from the first recorded start of the lap after it. */
function lapEnds(data: ReplayDataset): number[] {
  const starts = new Map<number, number>();
  let last = 0, finish = Infinity;
  for (const driver of data.drivers) for (const lap of driver.laps) {
    if (lap.number === null || lap.start === null) continue;
    starts.set(lap.number, Math.min(starts.get(lap.number) ?? Infinity, lap.start));
    last = Math.max(last, lap.number);
  }
  for (const driver of data.drivers) for (const lap of driver.laps)
    if (lap.number === last && lap.start !== null && lap.duration !== null) finish = Math.min(finish, lap.start + lap.duration);
  const times = [0];
  for (let lap = 1; lap <= last; lap++) {
    const end = lap === last ? finish : starts.get(lap + 1) ?? Infinity;
    // A clip holds only some of the laps its metadata lists.
    if (!(end > times[times.length - 1]) || end > data.window.duration) return [];
    times.push(end);
  }
  return times;
}

/** Race laps completed at `time`, as a fraction. The red-flag wait is part of the lap it stopped. */
export function lapsAt(times: readonly number[], time: number): number {
  const last = times.length - 1;
  if (last < 1 || time <= times[0]) return 0;
  if (time >= times[last]) return last;
  let lap = 0;
  while (times[lap + 1] <= time) lap++;
  return lap + (time - times[lap]) / (times[lap + 1] - times[lap]);
}
export function timeAtLaps(times: readonly number[], laps: number): number {
  const last = times.length - 1, at = Math.max(0, Math.min(last, laps)), lap = Math.min(last - 1, Math.floor(at));
  return times[lap] + (at - lap) * (times[lap + 1] - times[lap]);
}

/** Recorded positions at the end of every race lap, or null when the recording is not a whole race. */
export function raceStory(data: ReplayDataset): RaceStory | null {
  const times = lapEnds(data);
  if (times.length <= MIN_LAPS) return null;
  const lines = data.drivers.flatMap((driver): StoryLine[] => {
    const parked = driver.parkedAfter ?? Infinity;
    const points: StoryPoint[] = [];
    times.forEach((time, lap) => {
      const position = time <= parked ? asOf(driver.positions, time)?.[1] : undefined;
      if (position !== undefined) points.push([lap, position]);
    });
    const at = asOf(driver.positions, parked)?.[1];
    if (parked < times[times.length - 1] && at !== undefined) points.push([lapsAt(times, parked), at]);
    if (!points.length) return [];
    const final = asOf(driver.positions, times[times.length - 1])![1];
    const line = { driver, points, final, stops: [] };
    return [{ ...line, stops: (pitStops(data, driver, times[times.length - 1]) ?? []).map(([start]) => {
      const lap = lapsAt(times, start);
      return [lap, positionOn(line, lap)!] as const;
    }) }];
  });
  return { times, lines };
}

/** Height of a line between two laps; null once the car has parked. */
export function positionOn(line: Pick<StoryLine, 'points'>, lap: number): number | null {
  const next = line.points.findIndex(point => point[0] >= lap);
  if (next < 0) return null;
  const b = line.points[next], a = line.points[next - 1];
  if (!a || b[0] === lap) return b[0] === lap ? b[1] : null;
  return a[1] + (b[1] - a[1]) * (lap - a[0]) / (b[0] - a[0]);
}
/** The line drawn closest to a touch. `selectable` drops cars the replay cannot follow. */
export function nearestLine(story: RaceStory, lap: number, position: number, selectable = (driver: Driver) => driver.available): StoryLine | undefined {
  let best: StoryLine | undefined, distance = Infinity;
  for (const line of story.lines) {
    if (!selectable(line.driver)) continue;
    const at = positionOn(line, lap);
    if (at !== null && Math.abs(at - position) < distance) { distance = Math.abs(at - position); best = line; }
  }
  return best;
}
