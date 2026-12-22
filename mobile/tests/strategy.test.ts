import test from 'node:test';
import assert from 'node:assert/strict';
import { inPit, lapAt, lapReached, pitStops, snapshot } from '../src/replay';
import { replayData as clip } from '../src/state/fixture';
import { race, skip } from './race-file';

const byCode = (code: string) => race.drivers.find(d => d.code === code)!;

test('a lap stamped late at the restart does not bring back the old tyres', { skip }, () => {
  const ver = byCode('VER'), time = 1800;
  assert.equal(lapAt(ver, time)?.number, 1, 'the recording really does stamp lap 1 here');
  assert.equal(lapReached(ver, time), 2);
  const row = snapshot(ver, time);
  assert.equal(row.stint?.number, 2);
  assert.equal(row.tyreLaps, 1, 'the set was fitted with one lap already on it');
});
test('tyre age counts laps on the set and restarts at a stop', { skip }, () => {
  const ver = byCode('VER'), start = (number: number) => ver.laps.find(l => l.number === number)!.start! + 1;
  assert.deepEqual([start(16), start(17), start(18), start(35)].map(t => { const r = snapshot(ver, t); return [r.stint?.compound, r.tyreLaps]; }),
    [['MEDIUM', 15], ['MEDIUM', 0], ['MEDIUM', 1], ['HARD', 0]]);
});
test('stops exclude the red-flag wait and only count once finished', { skip }, () => {
  const ver = byCode('VER'), [wait, first, second] = ver.pits!;
  assert.equal(inPit(ver, wait[0] + 1), true);
  assert.deepEqual(pitStops(race, ver, wait[1] + 1), []);
  assert.deepEqual(pitStops(race, ver, first[1] - 1), []);
  assert.deepEqual(pitStops(race, ver, first[1]), [first]);
  assert.deepEqual(pitStops(race, ver, race.window.duration), [first, second]);
});
test('a recording without pit data reports unknown, not zero stops', () => {
  assert.ok(clip.drivers.every(d => pitStops(clip, d, 60) === null));
});
test('tyre age is unknown before a lap has started', () => {
  const row = snapshot({ ...clip.drivers[0], laps: [] }, 60);
  assert.equal(row.stint, null); assert.equal(row.tyreLaps, null);
});
