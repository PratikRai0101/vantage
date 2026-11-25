import test from 'node:test';
import assert from 'node:assert/strict';
import { asOf, closestBattle, deriveMoments, ReplayEngine } from '../src/replay/index';
import { replayData as data } from '../src/state/fixture';

const moments = deriveMoments(data);
test('moments are ordered recorded events with an earlier cursor to jump to', () => {
  assert.ok(moments.length >= 4 && moments.length <= 12, JSON.stringify(moments.map(m => m.title)));
  moments.forEach((m, i) => {
    assert.ok(m.time >= 0 && m.time <= 120 && m.seek <= m.time && m.seek >= 0);
    if (i) assert.ok(m.time >= moments[i - 1].time);
    assert.notEqual(m.selected, m.compare);
  });
});
test('every recorded rank gain is listed against the car it displaced', () => {
  const gains = moments.filter(m => m.kind === 'position');
  assert.deepEqual(gains.map(m => [m.title, m.detail]), [
    ['PIA to P9', 'Ahead of MAG'], ['SAR to P11', 'Ahead of OCO'], ['STR to P15', 'Ahead of HUL'],
  ]);
  for (const m of gains) {
    const driver = data.drivers.find(d => d.number === m.selected)!;
    assert.ok(asOf(driver.positions, m.time)![1] < asOf(driver.positions, m.time - .001)![1]);
  }
});
test('a close interval is reported once per fight and never beside its own rank change', () => {
  const battles = moments.filter(m => m.kind === 'battle');
  assert.ok(battles.some(m => m.title === 'TSU on BOT'));
  for (const b of battles) assert.ok(!moments.some(p => p.kind === 'position' && Math.abs(p.time - b.time) < 12
    && [p.selected, p.compare].sort().join() === [b.selected, b.compare].sort().join()));
});
test('jumping to a moment seeks, pauses, selects its pair and publishes once', () => {
  const e = new ReplayEngine(data); e.playPause();
  const moment = moments.find(m => m.title === 'STR to P15')!;
  let calls = 0; e.subscribe(() => calls++);
  e.jumpTo(moment);
  const state = e.getSnapshot();
  assert.equal(calls, 1); assert.equal(state.playing, false); assert.equal(state.time, moment.seek);
  assert.deepEqual([state.selected, state.compare, state.camera], [18, 27, 'battle']);
  assert.equal(e.battlePartner()?.number, 27);
});
test('the next moment is strictly after the cursor', () => {
  const e = new ReplayEngine(data);
  e.seek(0); assert.ok(e.nextMoment()!.seek > 0);
  e.seek(120); assert.equal(e.nextMoment(), undefined);
  e.seek(moments[2].seek); assert.notEqual(e.nextMoment(), moments[2]);
});
test('focusing the current fight keeps the clock running', () => {
  const e = new ReplayEngine(data); e.seek(81); e.playPause(); e.focusBattle(e.closestBattle()!);
  const state = e.getSnapshot();
  assert.deepEqual([state.selected, state.compare, state.camera, state.playing, state.time], [27, 18, 'battle', true, 81]);
});
test('session events, stops and red flags shape the moments of a whole race', () => {
  const race = { ...data, events: [{ time: 30, kind: 'flag' as const, title: 'Red flag', detail: 'Race control' }], suspensions: [[30, 60]] as const };
  const listed = deriveMoments(race);
  const red = listed.find(m => m.kind === 'event')!;
  assert.deepEqual([red.title, red.seek, red.camera, red.selected, red.compare], ['Red flag', 26, 'overview', 1, 11]);
  assert.ok(!listed.some(m => m.kind !== 'event' && m.time >= 30 && m.time < 60));
  // HUL in the lane: STR gained P15 from a stationary car, so nothing is claimed.
  const pitted = { ...data, drivers: data.drivers.map(d => d.number === 27 ? { ...d, pits: [[78, 100]] as const } : d) };
  assert.ok(!deriveMoments(pitted).some(m => m.title === 'STR to P15'));
  assert.notEqual(closestBattle(pitted, 81)?.chaser.code, 'HUL');
  assert.equal(closestBattle(race, 45), null);
});
