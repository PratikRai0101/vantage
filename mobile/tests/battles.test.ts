import test from 'node:test';
import assert from 'node:assert/strict';
import { battlePartner, closestBattle, freshInterval, ReplayEngine, snapshotDriver, standings } from '../src/replay/index';
import type { ReplayDataset } from '../src/replay/index';
import { replayData as data } from '../src/state/fixture';
import { race, skip } from './race-file';

test('closest battle is the smallest fresh recorded interval between adjacent moving cars', () => {
  for (let t = 0; t <= 120; t += 3) {
    const battle = closestBattle(data, t)!;
    const rows = standings(data, t);
    const index = rows.findIndex(row => row.driver === battle.chaser);
    assert.equal(rows[index - 1].driver, battle.ahead);
    assert.ok(t - battle.time <= 15 && battle.time <= t);
    for (let i = 1; i < rows.length; i++) {
      const value = freshInterval(rows[i]);
      if (value !== null && rows[i].route && rows[i - 1].route) assert.ok(battle.interval <= value);
    }
  }
  assert.deepEqual([closestBattle(data, 81)!.chaser.code, closestBattle(data, 81)!.ahead.code], ['HUL', 'STR']);
});
test('battle partner is an adjacent car, never self, and opening selection is the closest pair', () => {
  for (const t of [0, 25, 60, 81, 120]) for (const driver of data.drivers.filter(d => d.available)) {
    const partner = battlePartner(data, driver.number, t)!;
    const rows = standings(data, t).filter(row => row.driver.available);
    assert.equal(Math.abs(rows.findIndex(r => r.driver === driver) - rows.findIndex(r => r.driver === partner)), 1);
  }
  const battle = closestBattle(data, 0)!, state = new ReplayEngine(data).getSnapshot();
  assert.deepEqual([state.selected, state.compare], [battle.chaser.number, battle.ahead.number]);
});
test('stale, lapped and missing intervals are not treated as a close fight', () => {
  const row = snapshotDriver(data, 27, 81)!;
  assert.equal(freshInterval({ ...row, gap: [81 - 15.1, 1, .05] }), null);
  assert.equal(freshInterval({ ...row, gap: [81, '+1 LAP', '+1 LAP'] }), null);
  assert.equal(freshInterval({ ...row, gap: [81, 1, null] }), null);
  assert.equal(freshInterval({ ...row, gap: null }), null);
  const silent: ReplayDataset = { ...data, drivers: data.drivers.map(d => ({ ...d, intervals: [] })) };
  assert.equal(closestBattle(silent, 60), null);
  assert.equal(battlePartner(silent, 1, 60)?.code, 'PER');
});
/** The pair Battle frames from the jump, through the event, and on while playing. */
function assertPairHeld(recording: ReplayDataset) {
  const e = new ReplayEngine(recording), battles = e.moments.filter(m => m.camera === 'battle');
  assert.ok(battles.length > 0);
  for (const m of battles) {
    e.jumpTo(m);
    for (const t of [m.seek, m.time - .1, m.time, m.time + 1, m.time + 10]) assert.equal(e.battlePartner(t)?.number, m.compare, `${m.title} at ${t - m.time}`);
  }
}
test('Battle holds the moment’s own pair through the rank change it was opened for', () => assertPairHeld(data));
test('Battle holds every pair of the whole race', { skip }, () => assertPairHeld(race));
test('the held pair lasts until the viewer picks another driver, rival or camera', () => {
  const pass = new ReplayEngine(data).moments.find(m => m.title === 'PIA to P9')!, after = pass.time + 10;
  const nearest = battlePartner(data, pass.selected, after)!.number;
  assert.notEqual(nearest, pass.compare);
  const opened = () => { const e = new ReplayEngine(data); e.jumpTo(pass); return e; };
  const seeked = opened(); seeked.seek(after); seeked.setSpeed(2); assert.equal(seeked.battlePartner()?.number, pass.compare);
  // Another driver's neighbour is never the held rival of the selected one.
  assert.equal(seeked.battlePartner(after, 1), battlePartner(data, 1, after));
  const camera = opened(); camera.setCamera('battle'); assert.equal(camera.battlePartner(after)?.number, nearest);
  const driver = opened(); driver.selectDriver(1); assert.equal(driver.battlePartner(after), battlePartner(data, 1, after));
  const rival = opened(); rival.setCompare(1); assert.equal(rival.battlePartner(after)?.number, nearest);
});
test('a held rival that has parked is replaced by a car that is still running', () => {
  const pass = new ReplayEngine(data).moments.find(m => m.title === 'PIA to P9')!;
  const parked = { ...data, drivers: data.drivers.map(d => d.number === pass.compare ? { ...d, parkedAfter: pass.time + 5 } : d) };
  const e = new ReplayEngine(parked); e.jumpTo(pass);
  assert.equal(e.battlePartner(pass.time + 5)?.number, pass.compare);
  assert.notEqual(e.battlePartner(pass.time + 5.1)?.number, pass.compare);
  assert.equal(e.battlePartner(pass.time + 5.1)?.number, battlePartner(parked, pass.selected, pass.time + 5.1)?.number);
});
