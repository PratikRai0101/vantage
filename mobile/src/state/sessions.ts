import { parseRaceFile, type ReplayDataset } from '../replay';
import { readBundledAsset } from './bundled-asset';
import { replayData } from './fixture';

export type SessionId = 'clip' | 'race';
export const SESSIONS: readonly Readonly<{ id: SessionId; label: string; title: string; detail: string }>[] = [
  { id: 'clip', label: '2-min clip', title: 'Two-minute clip', detail: 'Laps 14–16' },
  { id: 'race', label: 'Full race', title: 'Full race', detail: 'Grid to chequered flag, including the red flag · 8 MB on device' },
];
export const isSessionId = (value: unknown): value is SessionId => SESSIONS.some(s => s.id === value);

/** The clip ships parsed; the race is only read when someone asks for it. */
export async function loadSession(id: SessionId): Promise<ReplayDataset> {
  if (id === 'clip') return replayData;
  // Metro requires a literal require to include this binary in the offline bundle.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return parseRaceFile(await readBundledAsset(require('../../assets/replay/race.bin')));
}
