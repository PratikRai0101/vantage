import { battlePartner, inPit, runningBattles, suspended } from './battles';
import type { CameraMode, Driver, ReplayDataset } from './models';
import { standings } from './sampling';

export type MomentKind = 'position' | 'battle' | 'event';
export type Moment = Readonly<{
  /** The recorded event, and the slightly earlier cursor a viewer should jump to. */
  time: number; seek: number;
  kind: MomentKind; title: string; detail: string;
  selected: number; compare: number; camera: CameraMode;
}>;
type Scored = Moment & { score: number };

export const LEAD_IN_SECONDS = 4;
const CLOSE_SECONDS = .3;
/** One fight produces many close samples; keep only its closest within this span. */
const BATTLE_SPAN_SECONDS = 90;
/** A rank change already tells the story of the same pair's nearby close interval. */
const MERGE_SECONDS = 12;
/** Ranks swap around a stop because a car is stationary, not because it was passed. */
const PIT_LEAD_SECONDS = 5, PIT_TAIL_SECONDS = 40;
/** Everyone is nose to tail off the grid; that is not a fight worth listing. */
const START_SECONDS = 30;
/** A two-hour race has hundreds of rank changes; the front of the field wins the remaining places. */
export const MAX_MOMENTS = 40;
const samePair = (a: Moment, b: Moment) => (a.selected === b.selected && a.compare === b.compare) || (a.selected === b.compare && a.compare === b.selected);
const stopping = (driver: Driver, time: number) => inPit(driver, time, PIT_LEAD_SECONDS, PIT_TAIL_SECONDS);
const seek = (time: number) => Math.max(0, time - LEAD_IN_SECONDS);

/** Rank changes exactly as recorded: a classification change, not a claimed overtake. */
function positionMoments(data: ReplayDataset): Scored[] {
  const { duration } = data.window, moments: Scored[] = [];
  for (const driver of data.drivers) {
    if (!driver.available) continue;
    for (let i = 1; i < driver.positions.length; i++) {
      const [time, position] = driver.positions[i], previous = driver.positions[i - 1][1];
      if (time <= 0 || time > duration || position >= previous || suspended(data, time) || stopping(driver, time)) continue;
      const other = data.drivers.find(d => d.available && d !== driver
        && d.positions.some(([t, p], j) => t === time && j > 0 && d.positions[j - 1][1] === position && p > position))
        ?? battlePartner(data, driver.number, time);
      if (!other || stopping(other, time) || (other.parkedAfter ?? Infinity) < time) continue;
      const moment: Scored = {
        time, seek: seek(time), kind: 'position', camera: 'battle',
        title: position === 1 ? `${driver.code} leads` : `${driver.code} to P${position}`,
        detail: `Ahead of ${other.code}`, selected: driver.number, compare: other.number, score: 40 - 2 * position,
      };
      // A pair trading places repeatedly is one fight.
      if (!moments.some(m => samePair(m, moment) && Math.abs(m.time - time) < BATTLE_SPAN_SECONDS)) moments.push(moment);
    }
  }
  return moments;
}
function battleMoments(data: ReplayDataset): Scored[] {
  const found: (Scored & { interval: number })[] = [];
  const candidates = data.drivers.flatMap(d => d.available
    ? d.intervals.flatMap(([time, , interval]) => time >= 0 && time <= data.window.duration && typeof interval === 'number' && interval <= CLOSE_SECONDS ? { time, driver: d } : [])
    : []).sort((a, b) => a.time - b.time);
  for (const { time, driver } of candidates) {
    const battle = runningBattles(data, time).find(b => b.chaser === driver && b.time === time);
    if (!battle || stopping(battle.chaser, time) || stopping(battle.ahead, time)
      || data.events?.some(e => e.kind === 'start' && time >= e.time && time < e.time + START_SECONDS)) continue;
    const moment = {
      time: battle.time, seek: seek(battle.time), kind: 'battle' as const, camera: 'battle' as const,
      title: `${battle.chaser.code} on ${battle.ahead.code}`, detail: `${battle.interval.toFixed(3)}s interval`,
      selected: battle.chaser.number, compare: battle.ahead.number, interval: battle.interval, score: 34 - 2 * battle.position,
    };
    const known = found.findIndex(m => samePair(m, moment) && Math.abs(m.time - moment.time) < BATTLE_SPAN_SECONDS);
    if (known < 0) found.push(moment);
    else if (moment.interval < found[known].interval) found[known] = moment;
  }
  return found;
}
function eventMoments(data: ReplayDataset): Scored[] {
  return (data.events ?? []).flatMap(event => {
    const [first, second] = standings(data, event.time).filter(row => row.driver.available);
    return first && second && event.time >= 0 && event.time <= data.window.duration ? [{
      time: event.time, seek: seek(event.time), kind: 'event' as const, camera: 'overview' as const,
      title: event.title, detail: event.detail, selected: first.driver.number, compare: second.driver.number, score: Infinity,
    }] : [];
  });
}

/** Recorded events worth jumping to, in time order. Nothing here is simulated or predicted. */
export function deriveMoments(data: ReplayDataset): readonly Moment[] {
  const positions = positionMoments(data);
  const battles = battleMoments(data).filter(b => !positions.some(p => samePair(p, b) && Math.abs(p.time - b.time) < MERGE_SECONDS));
  const kept = [...eventMoments(data), ...positions, ...battles]
    .sort((a, b) => b.score - a.score || a.time - b.time).slice(0, MAX_MOMENTS)
    .sort((a, b) => a.time - b.time || a.selected - b.selected);
  return Object.freeze(kept.map(({ time, seek, kind, title, detail, selected, compare, camera }) => ({ time, seek, kind, title, detail, selected, compare, camera })));
}
