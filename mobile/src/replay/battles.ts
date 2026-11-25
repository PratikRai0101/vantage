import type { Driver, DriverSnapshot, ReplayDataset } from './models';
import { standings } from './sampling';

/** Interval events arrive every few seconds; an older one no longer describes "now". */
export const INTERVAL_FRESH_SECONDS = 15;
/** Prefer the car ahead unless the car behind is clearly closer, so the pair does not flicker. */
const BEHIND_BIAS_SECONDS = .3;

export type Battle = Readonly<{ chaser: Driver; ahead: Driver; interval: number; time: number; /** The place being fought for. */ position: number }>;

export const inPit = (driver: Driver, time: number, lead = 0, tail = 0) =>
  driver.pits?.some(([start, end]) => time >= start - lead && time <= end + tail) ?? false;
/** Between a red flag and the recorded restart the last intervals describe nothing. */
export const suspended = (data: ReplayDataset, time: number) =>
  data.suspensions?.some(([start, end]) => time >= start && time < end) ?? false;

/** The recorded interval to the car ahead, or null when absent, lapped or stale. */
export function freshInterval(row: DriverSnapshot): number | null {
  const gap = row.gap;
  if (!gap || row.time - gap[0] > INTERVAL_FRESH_SECONDS) return null;
  return typeof gap[2] === 'number' && Number.isFinite(gap[2]) && gap[2] >= 0 ? gap[2] : null;
}
const running = (row: DriverSnapshot) => row.driver.available && row.position !== null && row.route !== null && !inPit(row.driver, row.time);

/** Every adjacent running pair with a fresh recorded interval. Never derived from scene distance. */
export function runningBattles(data: ReplayDataset, time: number): Battle[] {
  if (suspended(data, time)) return [];
  const all = standings(data, time);
  return all.flatMap((row, i) => {
    const ahead = all[i - 1];
    // An interval refers to the next classified car, so a hidden neighbour breaks the pair.
    if (!ahead || !running(row) || !running(ahead) || row.position !== ahead.position! + 1) return [];
    const interval = freshInterval(row);
    return interval === null ? [] : [{ chaser: row.driver, ahead: ahead.driver, interval, time: row.gap![0], position: ahead.position! }];
  });
}
export function closestBattle(data: ReplayDataset, time: number): Battle | null {
  return runningBattles(data, time).reduce<Battle | null>((best, b) => !best || b.interval < best.interval ? b : best, null);
}

/** Closest recorded neighbour of one driver, falling back to the car ahead. */
export function battlePartner(data: ReplayDataset, selected: number, time: number): Driver | undefined {
  const rows = standings(data, time).filter(row => row.driver.available && (row.route || row.driver.number === selected));
  const index = rows.findIndex(row => row.driver.number === selected);
  const mine = rows[index];
  if (!mine || mine.position === null) return rows.find(row => row.driver.number !== selected)?.driver;
  const ahead = rows[index - 1], behind = rows[index + 1];
  if (!ahead || !behind) return (ahead ?? behind)?.driver;
  const toAhead = freshInterval(mine), toBehind = freshInterval(behind);
  const behindCloser = toBehind !== null && behind.position === mine.position + 1
    && (toAhead === null ? !ahead.route : toBehind + BEHIND_BIAS_SECONDS < toAhead);
  return (behindCloser ? behind : ahead).driver;
}
