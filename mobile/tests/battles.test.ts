import test from 'node:test';
import assert from 'node:assert/strict';
import { battlePartner, closestBattle, freshInterval, ReplayEngine, snapshotDriver, standings } from '../src/replay/index';
import type { ReplayDataset } from '../src/replay/index';
import { replayData as data } from '../src/state/fixture';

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
