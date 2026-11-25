import { battlePartner, closestBattle } from './battles';
import type { ReplayDataset } from './models';

export type MomentKind = 'position' | 'battle';
export type Moment = Readonly<{
  /** The recorded event, and the slightly earlier cursor a viewer should jump to. */
  time: number; seek: number;
  kind: MomentKind; title: string; detail: string;
  selected: number; compare: number;
}>;

const LEAD_IN_SECONDS = 4;
const CLOSE_SECONDS = .3;
/** One fight produces many close samples; keep only its closest within this span. */
const BATTLE_SPAN_SECONDS = 90;
/** A rank change already tells the story of the same pair's nearby close interval. */
const MERGE_SECONDS = 12;
const samePair = (a: Moment, b: Moment) => (a.selected === b.selected && a.compare === b.compare) || (a.selected === b.compare && a.compare === b.selected);

/** Rank changes exactly as recorded. "Takes" is a classification change, not a claimed overtake. */
function positionMoments(data: ReplayDataset): Moment[] {
  const { duration } = data.window, moments: Moment[] = [];
  for (const driver of data.drivers) {
    if (!driver.available) continue;
    for (let i = 1; i < driver.positions.length; i++) {
      const [time, position] = driver.positions[i], previous = driver.positions[i - 1][1];
      if (time <= 0 || time > duration || position >= previous) continue;
      const other = data.drivers.find(d => d.available && d !== driver
        && d.positions.some(([t, p], j) => t === time && j > 0 && d.positions[j - 1][1] === position && p > position))
        ?? battlePartner(data, driver.number, time);
      if (!other) continue;
      moments.push({
        time, seek: Math.max(0, time - LEAD_IN_SECONDS), kind: 'position',
        title: position === 1 ? `${driver.code} leads` : `${driver.code} to P${position}`,
        detail: `Ahead of ${other.code}`, selected: driver.number, compare: other.number,
      });
    }
  }
  return moments;
}
function battleMoments(data: ReplayDataset): Moment[] {
  const found: (Moment & { interval: number })[] = [];
  for (let t = 0; t <= data.window.duration; t += 2) {
    const battle = closestBattle(data, t);
    if (!battle || battle.interval > CLOSE_SECONDS || battle.time < 0) continue;
    const moment = {
      time: battle.time, seek: Math.max(0, battle.time - LEAD_IN_SECONDS), kind: 'battle' as const,
      title: `${battle.chaser.code} on ${battle.ahead.code}`, detail: `${battle.interval.toFixed(3)}s interval`,
      selected: battle.chaser.number, compare: battle.ahead.number, interval: battle.interval,
    };
    const known = found.findIndex(m => samePair(m, moment) && Math.abs(m.time - moment.time) < BATTLE_SPAN_SECONDS);
    if (known < 0) found.push(moment);
    else if (moment.interval < found[known].interval) found[known] = moment;
  }
  return found.map(({ interval: _interval, ...moment }) => moment);
}

/** Recorded events worth jumping to, in time order. Nothing here is simulated or predicted. */
export function deriveMoments(data: ReplayDataset): readonly Moment[] {
  const positions = positionMoments(data);
  const battles = battleMoments(data).filter(b => !positions.some(p => samePair(p, b) && Math.abs(p.time - b.time) < MERGE_SECONDS));
  return Object.freeze([...positions, ...battles].sort((a, b) => a.time - b.time || a.selected - b.selected));
}
