import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionFacts } from '../src/replay/index';
import { replayData } from '../src/state/fixture';

test('session copy is derived from the recording, not typed into screens', () => {
  assert.deepEqual(sessionFacts(replayData), {
    circuit: 'Suzuka', year: '2024', date: '7 Apr', sessionKey: '9496', totalLaps: 53, moving: 17, total: 20,
    unavailable: ['RIC', 'ALB', 'ZHO'], windowLabel: '05:55–05:57 UTC',
  });
  const fewer = { ...replayData, drivers: replayData.drivers.slice(0, 2).map(d => ({ ...d, laps: [] })) };
  assert.equal(sessionFacts(fewer).totalLaps, null);
  assert.equal(sessionFacts(fewer).total, 2);
});
