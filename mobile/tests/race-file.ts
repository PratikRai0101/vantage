import { existsSync, readFileSync } from 'node:fs';
import { parseRaceFile } from '../src/replay/index';
import { replayData as clip } from '../src/state/fixture';

// The packed race is not redistributed with the repository; build it with pipeline/README.md.
const file = new URL('../assets/replay/race.bin', import.meta.url);
/** Pass to every test that reads `race`: without the file it is only a stand-in. */
export const skip = existsSync(file) ? false : 'assets/replay/race.bin has not been built';
const load = () => {
  const bytes = readFileSync(file);
  return parseRaceFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
};
export const race = skip ? clip : load();
