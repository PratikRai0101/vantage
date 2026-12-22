import test from 'node:test';
import assert from 'node:assert/strict';
import { asOf, parseRaceFile, routeAt, snapshot, type ReplayDataset } from '../src/replay/index';
import { replayData } from '../src/state/fixture';

/** Writes the layout documented in pipeline/scripts/build_race.py, so reader and writer stay independent. */
function pack(data: ReplayDataset, mutate: (header: any) => void = () => {}): ArrayBuffer {
  const parts: Uint8Array[] = []; let cursor = 0;
  const add = (...columns: (Int32Array | Uint16Array | Uint8Array)[]) => {
    const offset = cursor;
    for (const c of columns) { const bytes = new Uint8Array(c.buffer); parts.push(bytes); cursor += bytes.length; }
    const pad = -cursor & 3; parts.push(new Uint8Array(pad)); cursor += pad;
    return offset;
  };
  const header = structuredClone(data) as any;
  for (const driver of header.drivers) {
    const r = driver.route, t = driver.telemetry, ms = (rows: number[][]) => Int32Array.from(rows, x => Math.round(x[0] * 1000));
    driver.route = { count: r.length, offset: add(ms(r), Uint16Array.from(r, (x: number[]) => Math.floor(x[1] * 65536))) };
    driver.telemetry = { count: t.length, offset: add(ms(t), Uint16Array.from(t, (x: any) => x[1] ?? 0xffff), Uint16Array.from(t, (x: any) => x[5] ?? 0xffff),
      Uint8Array.from(t, (x: any) => x[2] ?? 0xff), Uint8Array.from(t, (x: any) => (x[4] ?? 15) | (x[3] ?? 2) << 4)) };
  }
  mutate(header);
  const text = new TextEncoder().encode(JSON.stringify(header)), base = (8 + text.length + 3) & ~3;
  const out = new Uint8Array(base + cursor), view = new DataView(out.buffer);
  out.set([86, 82, 80, 49]); view.setUint32(4, text.length, true); out.set(text, 8);
  let at = base; for (const part of parts) { out.set(part, at); at += part.length; }
  return out.buffer;
}
const packed = parseRaceFile(pack(replayData));

test('a packed race reads the same recorded values as the validated rows', () => {
  for (const [i, driver] of replayData.drivers.entries()) {
    const other = packed.drivers[i];
    assert.equal(other.telemetry.length, driver.telemetry.length);
    for (let j = 0; j < driver.telemetry.length; j += 7) assert.deepEqual(other.telemetry.at(j), driver.telemetry.at(j));
    assert.deepEqual(other.telemetry.at(-1), driver.telemetry.at(-1));
    assert.equal(other.telemetry.at(driver.telemetry.length), undefined);
    for (let t = 0; t <= 120; t += 1.7) {
      const a = routeAt(driver.route, t), b = routeAt(other.route, t);
      assert.equal(!!a, !!b);
      // One 65536th of a lap is about nine centimetres of Suzuka.
      if (a && b) assert.ok(Math.abs(((a.phase - b.phase + 1.5) % 1) - .5) <= 1 / 65536 + 1e-9);
      const { driver: _a, route: _ra, ...x } = snapshot(driver, t), { driver: _b, route: _rb, ...y } = snapshot(other, t);
      assert.deepEqual(y, x);
    }
  }
});
test('columnar lookups search timestamps without building rows', () => {
  let built = 0;
  const times = Array.from({ length: 1000 }, (_, i) => i);
  const series = { length: 1000, timeAt: (i: number) => times[i], at: (i: number) => { built++; return [times[i], i] as const; } };
  assert.deepEqual(asOf(series, 500.5), [500, 500]); assert.equal(built, 1);
});
test('missing cells stay null and a malformed file is rejected', () => {
  const missing = structuredClone(replayData) as any;
  missing.drivers[0].telemetry[0] = [missing.drivers[0].telemetry[0][0], null, null, null, null, null];
  assert.deepEqual(parseRaceFile(pack(missing)).drivers[0].telemetry.at(0)!.slice(1), [null, null, null, null, null]);
  assert.throws(() => parseRaceFile(new ArrayBuffer(4)), TypeError);
  assert.throws(() => parseRaceFile(new ArrayBuffer(64)), TypeError);
  assert.throws(() => parseRaceFile(pack(replayData).slice(0, -4096)), TypeError);
  assert.throws(() => parseRaceFile(pack(replayData, h => { h.drivers[0].route.count = 1e9; })), TypeError);
  assert.throws(() => parseRaceFile(pack(replayData, h => { h.drivers[0].coverage.telemetry.count++; })), TypeError);
  assert.throws(() => parseRaceFile(pack(replayData, h => { h.suspensions = [[5, 1]]; })), TypeError);
  assert.throws(() => parseRaceFile(pack(replayData, h => { h.events = [{ time: 'soon', kind: 'flag', title: 'x', detail: '' }]; })), TypeError);
});
