import type { ReplayDataset } from './models';

export type SessionFacts = Readonly<{
  circuit: string; year: string; date: string; sessionKey: string;
  totalLaps: number | null; moving: number; total: number; unavailable: readonly string[];
  /** e.g. 05:55–05:57 UTC */
  windowLabel: string;
}>;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Screen copy comes from the loaded recording, so a second session cannot inherit the first one's claims. */
export function sessionFacts(data: ReplayDataset): SessionFacts {
  const text = (value: unknown) => typeof value === 'string' && value ? value : '—';
  const start = new Date(Date.parse(data.window.start)), end = new Date(Date.parse(data.window.end));
  const laps = data.drivers.flatMap(d => d.laps.flatMap(lap => lap.number ?? []));
  const clock = (date: Date) => date.toISOString().slice(11, 16);
  const key = data.session.session_key;
  return {
    circuit: text(data.session.circuit_short_name), year: String(start.getUTCFullYear()),
    date: `${start.getUTCDate()} ${MONTHS[start.getUTCMonth()]}`,
    sessionKey: typeof key === 'number' || typeof key === 'string' ? String(key) : '—',
    totalLaps: laps.length ? laps.reduce((a, b) => Math.max(a, b)) : null,
    moving: data.drivers.filter(d => d.available).length, total: data.drivers.length,
    unavailable: data.drivers.filter(d => !d.available).map(d => d.code ?? String(d.number)),
    windowLabel: `${clock(start)}–${clock(end)} UTC`,
  };
}
