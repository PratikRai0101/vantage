import test from 'node:test';
import assert from 'node:assert/strict';
import { CHANNELS, tracePath } from '../src/components/trace-path';
import { replayData as data } from '../src/state/fixture';
import type { Driver } from '../src/replay/index';

const base = data.drivers.find(d => d.available)!;
const speed = { column: 1, maximum: 400, height: 100 } as const;
type Row = [number, number | null, number | null, 0 | 1 | null, number | null, number | null];
const driver = (...telemetry: Row[]): Driver => ({ ...base, telemetry });
const linear = (t: number) => t / 10;

test('samples hold, step at the next timestamp and go blank after two seconds', () => {
  const d = driver([0, 400, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0], [6, 200, 0, 0, 0, 0]);
  assert.equal(tracePath(d, speed, 0, 10, linear, 100), 'M0.00,0.00H10.00L10.00,100.00H30.00M60.00,50.00H80.00');
});
test('a window starts with the sample already held and never reads past its end', () => {
  const d = driver([0, 400, 0, 0, 0, 0], [1, 200, 0, 0, 0, 0], [3, 0, 0, 0, 0, 0]);
  assert.equal(tracePath(d, speed, 1.5, 2.5, t => t - 1.5, 100), 'M0.00,50.00H100.00');
});
test('missing, out-of-range and off-axis values are gaps, not zeros', () => {
  assert.equal(tracePath(driver([0, null, 0, 0, 0, 0], [1, 401, 0, 0, 0, 0], [2, -1, 0, 0, 0, 0]), speed, 0, 10, linear, 100), '');
  assert.equal(tracePath(driver([0, 10, 0, 0, 0, 0]), speed, 0, 10, () => null, 100), '');
  assert.equal(tracePath({ ...base, available: false }, speed, 0, 10, linear, 100), '');
  assert.equal(tracePath(undefined, speed, 0, 10, linear, 100), '');
});
test('every channel draws the bundled recording', () => {
  for (const channel of CHANNELS) assert.ok(tracePath(base, channel, 0, 120, t => t / 120, 320).length > 100, channel.key);
});
