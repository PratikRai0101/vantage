import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { distanceAt, lapTrace, parseRaceFile, startLinePhase, timeAtDistance, type Driver } from '../src/replay/index';
import { replayData as clip } from '../src/state/fixture';

// The packed race is not redistributed with the repository; build it with pipeline/README.md.
const file = new URL('../assets/replay/race.bin', import.meta.url);
const skip = existsSync(file) ? false : 'assets/replay/race.bin has not been built';
const load = () => { const bytes = readFileSync(file); return parseRaceFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer); };
const race = skip ? clip : load();
const line = startLinePhase(race)!;
const lapOf = (d: Driver, n: number) => d.laps.find(lap => lap.number === n);

test('the start line is one place, agreed by both recordings', { skip }, () => {
  assert.ok(line > .96 && line < .97, String(line));
  assert.ok(Math.abs(startLinePhase(clip)! - line) < .003);
  assert.equal(startLinePhase({ ...clip, drivers: clip.drivers.map(d => ({ ...d, route: [] })) }), null);
});
test('every ordinary racing lap runs from line to line without going backwards', { skip }, () => {
  let laps = 0;
  for (const d of race.drivers) for (const lap of d.laps) {
    if (lap.start === null || lap.duration === null || lap.duration > 130 || lap.start < 2100) continue;
    const trace = lapTrace(d, lap, line);
    // A lap that runs past the end of the recording still draws, but is not complete.
    if (!trace || trace.times.at(-1)! < trace.end - 1) continue;
    laps++;
    assert.ok(Math.abs(trace.distance[0]) < .02 && Math.abs(trace.distance.at(-1)! - 1) < .03, `${d.code} ${lap.number}: ${trace.distance[0]}…${trace.distance.at(-1)}`);
    for (let i = 1; i < trace.distance.length; i++) assert.ok(trace.distance[i] >= trace.distance[i - 1]);
  }
  assert.ok(laps > 750, String(laps));
});
test('distance and time are inverse, and never extrapolate past a lap', { skip }, () => {
  const ver = race.drivers.find(d => d.number === 1)!, trace = lapTrace(ver, lapOf(ver, 30), line)!;
  for (let x = .02; x < .98; x += .03) assert.ok(Math.abs(distanceAt(trace, timeAtDistance(trace, x)!)! - x) < 1e-9);
  assert.equal(distanceAt(trace, trace.start - 5), null); assert.equal(timeAtDistance(trace, 1.2), null); assert.equal(distanceAt(trace, NaN), null);
});
test('two drivers reach the same corner at a similar speed only when aligned by distance', { skip }, () => {
  // Alignment sanity: the slowest point of one lap is close to the other driver's slowest point.
  const slowest = (n: number) => {
    const d = race.drivers.find(x => x.number === n)!, trace = lapTrace(d, lapOf(d, 30), line)!;
    let best = Infinity, at = 0;
    for (let i = 0; i < d.telemetry.length; i++) {
      const [t, speed] = d.telemetry.at(i)!;
      if (t >= trace.start && t <= trace.end && speed !== null && speed < best) { best = speed; at = distanceAt(trace, t) ?? at; }
    }
    return at;
  };
  assert.ok(Math.abs(slowest(1) - slowest(4)) < .02, `${slowest(1)} ${slowest(4)}`);
});
test('incomplete, unrecorded and broken laps give no trace', { skip }, () => {
  const ver = race.drivers.find(d => d.number === 1)!, lap = lapOf(ver, 30)!;
  assert.equal(lapTrace(ver, null, line), null); assert.equal(lapTrace(ver, lap, null), null);
  assert.equal(lapTrace(ver, { ...lap, duration: null }, line), null); assert.equal(lapTrace(ver, { ...lap, start: null }, line), null);
  assert.equal(lapTrace({ ...ver, route: [[lap.start! + 1, line], [lap.start! + 20, (line + .2) % 1]] as const }, lap, line), null);
});
test('the packed race keeps the clip’s recorded values', { skip }, () => {
  assert.equal(race.drivers.length, 20); assert.equal(race.window.duration, 7020);
  assert.deepEqual(race.events!.map(e => e.title), ['Race start', 'Red flag', 'Standing restart', 'Double yellow', 'Chequered flag']);
  const parked = race.drivers.filter(d => d.parkedAfter !== undefined);
  assert.deepEqual(parked.map(d => d.code).sort(), ['ALB', 'RIC', 'ZHO']);
  for (const d of parked) assert.ok(d.route.at(-1)![0] <= d.parkedAfter! + 10);
});
