import type { Driver, DriverSnapshot, ReplayDataset } from './models';
import { standings } from './sampling';

/** Interval events arrive every few seconds; an older one no longer describes "now". */
export const INTERVAL_FRESH_SECONDS = 15;
/** Prefer the car ahead unless the car behind is clearly closer, so the pair does not flicker. */
const BEHIND_BIAS_SECONDS = .3;

export type Battle = Readonly<{ chaser: Driver; ahead: Driver; interval: number; time: number }>;

/** The recorded interval to the car ahead, or null when absent, lapped or stale. */
export function freshInterval(row: DriverSnapshot): number | null {
  const gap = row.gap;
  if (!gap || row.time - gap[0] > INTERVAL_FRESH_SECONDS) return null;
  return typeof gap[2] === 'number' && Number.isFinite(gap[2]) && gap[2] >= 0 ? gap[2] : null;
}
const running = (row: DriverSnapshot) => row.driver.available && row.position !== null && row.route !== null;

/** Nearest recorded pair in running order at this cursor. Never derived from scene distance. */
export function closestBattle(data: ReplayDataset, time: number): Battle | null {
  let best: Battle | null = null;
  const all = standings(data, time);
  for (let i = 1; i < all.length; i++) {
    const row = all[i], ahead = all[i - 1];
    // An interval refers to the next classified car, so a hidden neighbour breaks the pair.
    if (!running(row) || !running(ahead) || row.position !== ahead.position! + 1) continue;
    const interval = freshInterval(row);
    if (interval !== null && (!best || interval < best.interval)) best = { chaser: row.driver, ahead: ahead.driver, interval, time: row.gap![0] };
  }
  return best;
}

/** Closest recorded neighbour of one driver, falling back to the car ahead. */
export function battlePartner(data: ReplayDataset, selected: number, time: number): Driver | undefined {
  const rows = standings(data, time).filter(row => row.driver.available);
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
