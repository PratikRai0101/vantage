import test from 'node:test';
import assert from 'node:assert/strict';
import { ReplayEngine, type ReplayDataset } from '../src/replay/index';
import { replayData as data } from '../src/state/fixture';
import { race, skip } from './race-file';

test('a transport step clamps, publishes once and leaves playback as it was', () => {
  for (const playing of [false, true]) {
    const e = new ReplayEngine(data); e.seek(50); if (playing) e.playPause();
    let calls = 0; e.subscribe(() => calls++);
    e.skipTo(e.getTime() + 10);
    assert.deepEqual([e.getTime(), e.getClock(), e.getSnapshot().time, e.getSnapshot().playing, calls], [60, 60, 60, playing, 1]);
    e.skipTo(-5); assert.equal(e.getTime(), 0); e.skipTo(NaN); assert.equal(e.getTime(), 0);
  }
  const e = new ReplayEngine(data); e.playPause(); e.skipTo(500); e.step(.1);
  assert.deepEqual([e.getTime(), e.getSnapshot().playing], [120, false]);
});
/** Every moment must be reachable one press at a time, in both directions. */
function assertMomentsWalk(recording: ReplayDataset) {
  const e = new ReplayEngine(recording), seeks = [...new Set(e.moments.map(m => m.seek))];
  const forward: number[] = [], back: number[] = [];
  e.seek(0); if (seeks[0] === 0) forward.push(0);
  for (let m = e.nextMoment(); m; m = e.nextMoment()) { e.jumpTo(m, true); forward.push(m.seek); }
  assert.deepEqual(forward, seeks);
  e.seek(recording.window.duration);
  for (let m = e.previousMoment(); m; m = e.previousMoment()) { e.jumpTo(m, true); back.push(m.seek); }
  assert.deepEqual(back.reverse(), seeks);
}
test('next and previous walk every moment of the clip', () => assertMomentsWalk(data));
test('next and previous walk every moment of the whole race', { skip }, () => assertMomentsWalk(race));
test('previous while playing leaves a mark that has only just been passed', () => {
  const e = new ReplayEngine(data), moments = e.moments, i = moments.findIndex((m, j) => j > 0 && m.seek - moments[j - 1].seek > 6);
  e.seek(moments[i].seek + 1);
  assert.equal(e.previousMoment(), moments[i]);
  e.playPause(); assert.equal(e.previousMoment()!.seek, moments[i - 1].seek);
  e.skipTo(moments[i].seek + 4); assert.equal(e.previousMoment(), moments[i]);
  e.jumpTo(moments[i], true); assert.equal(e.getSnapshot().playing, true);
  e.jumpTo(moments[i]); assert.equal(e.getSnapshot().playing, false);
});
test('lap steps follow the selected driver’s recorded lap starts', () => {
  const e = new ReplayEngine(data); e.selectDriver(1);
  const starts = data.drivers.find(d => d.number === 1)!.laps.flatMap(l => l.start !== null && l.start > 0 && l.start < 120 ? l.start : []);
  assert.ok(starts.length > 0);
  e.seek(0); assert.equal(e.nextLap(), starts[0]);
  e.skipTo(starts[0]); assert.notEqual(e.nextLap(), starts[0]); assert.notEqual(e.previousLap(), starts[0]);
  e.skipTo(starts[0] + 5); assert.equal(e.previousLap(), starts[0]);
  e.seek(120); assert.equal(e.nextLap(), undefined);
  assert.notEqual(e.nextLap(0, 4), e.nextLap(0, 1));
});
test('lap steps stay chronological through the red flag, and a retired car has no next lap', { skip }, () => {
  const e = new ReplayEngine(race); e.selectDriver(1); e.seek(0);
  const seen: number[] = [];
  for (let t = e.nextLap(); t !== undefined; t = e.nextLap()) { e.skipTo(t); seen.push(t); }
  assert.ok(seen.length >= 52); assert.deepEqual(seen, [...seen].sort((a, b) => a - b));
  assert.equal(e.nextLap(200, 3), undefined);
});
test('a stoppage skips to just before the recorded restart, and only from inside it', () => {
  const at = (suspensions: ReplayDataset['suspensions']) => new ReplayEngine({ ...data, suspensions });
  const stopped = at([[30, 80]]);
  assert.deepEqual([29.9, 30, 75.9, 76, 80].map(t => stopped.restartAfter(t)), [undefined, 76, 76, undefined, undefined]);
  assert.equal(at([[30, 120]]).restartAfter(60), undefined);
  assert.equal(new ReplayEngine(data).restartAfter(60), undefined);
});
test('the race’s red flag is one press', { skip }, () => {
  const e = new ReplayEngine(race); e.seek(100); e.playPause(); e.skipTo(e.restartAfter()!);
  assert.deepEqual([e.getTime(), e.getSnapshot().playing, e.restartAfter()], [1957, true, undefined]);
});
