import test from 'node:test';
import assert from 'node:assert/strict';
import { lapsAt, nearestLine, positionOn, raceStory, timeAtLaps } from '../src/replay';
import { replayData as clip } from '../src/state/fixture';
import { race, skip } from './race-file';

const story = skip ? null : raceStory(race);
const line = (code: string) => story!.lines.find(l => l.driver.code === code)!;

test('a two-minute clip has no race story', () => assert.equal(raceStory(clip), null));
test('laps and times convert both ways and clamp at the ends', () => {
  const times = [0, 100, 300, 400];
  assert.equal(lapsAt(times, 200), 1.5); assert.equal(timeAtLaps(times, 1.5), 200);
  assert.equal(lapsAt(times, -5), 0); assert.equal(lapsAt(times, 999), 3);
  assert.equal(timeAtLaps(times, -1), 0); assert.equal(timeAtLaps(times, 9), 400);
  for (const t of [0, 1, 99.9, 100, 299, 400]) assert.ok(Math.abs(timeAtLaps(times, lapsAt(times, t)) - t) < 1e-9);
});
test('the whole race has 53 increasing laps despite the late-stamped lap 1', { skip }, () => {
  assert.equal(story!.times.length, 54);
  story!.times.forEach((t, i) => assert.ok(i === 0 || t > story!.times[i - 1]));
  assert.ok(story!.times[1] < 200 && story!.times[2] > 1800, 'the red flag falls inside lap 2');
});
test('lines start on the recorded grid and end in the recorded order', { skip }, () => {
  assert.equal(story!.lines.length, 20);
  const grid = story!.lines.map(l => l.points[0]);
  assert.ok(grid.every(([lap]) => lap === 0));
  assert.deepEqual(grid.map(p => p[1]).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.equal(new Set(story!.lines.map(l => l.final)).size, 20, 'every row of the chart has one name');
  const top = [...story!.lines].filter(l => l.points.at(-1)![0] === 53).sort((a, b) => a.points.at(-1)![1] - b.points.at(-1)![1]);
  assert.deepEqual(top.slice(0, 5).map(l => l.driver.code), ['VER', 'PER', 'SAI', 'LEC', 'NOR']);
});
test('a parked car stops where it stopped', { skip }, () => {
  assert.ok(line('RIC').points.at(-1)![0] < 1);
  const zhou = line('ZHO').points.at(-1)![0];
  assert.ok(zhou > 12 && zhou < 15); assert.equal(positionOn(line('ZHO'), 40), null);
});
test('stops sit on the line and leave out the red-flag wait', { skip }, () => {
  const ver = line('VER');
  assert.equal(ver.stops.length, 2);
  for (const [lap, position] of ver.stops) assert.equal(positionOn(ver, lap), position);
});
test('a touch picks the closest line still running', { skip }, () => {
  assert.equal(nearestLine(story!, 53, 1)?.driver.code, 'VER');
  assert.equal(nearestLine(story!, 0, 3.2)?.driver.code, 'NOR');
  assert.notEqual(nearestLine(story!, 40, 18)?.driver.code, 'ZHO');
});
