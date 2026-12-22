import type { ReplayDataset, RouteSample, Series, TelemetrySample } from './models';
import { parseReplayDataset } from './validation';

/** Layout is documented where it is written: pipeline/scripts/build_race.py. */
const MAGIC = 0x31505256; // "VRP1", little-endian
const ROUTE_BYTES = 6, TELEMETRY_BYTES = 10;
type Section = { offset: number; count: number };

function fail(reason: string): never { throw new TypeError(`Invalid race file: ${reason}`); }
function section(value: unknown, bytesPerRow: number, available: number, name: string): Section {
  const { offset, count } = (value ?? {}) as Partial<Section>;
  if (!Number.isInteger(offset) || !Number.isInteger(count) || offset! < 0 || count! < 0 || offset! % 4) fail(name);
  if (offset! + count! * bytesPerRow > available) fail(`${name} runs past the end of the file`);
  return { offset: offset!, count: count! };
}
function ordered(times: Int32Array, name: string) {
  for (let i = 1; i < times.length; i++) if (times[i] < times[i - 1]) fail(`${name} unsorted timestamps`);
}
/** Rows are built on demand; lookups search `times` directly and allocate nothing. */
function columnar<T>(times: Int32Array, row: (index: number) => T): Series<T> {
  return Object.freeze({
    length: times.length,
    timeAt: (index: number) => times[index] / 1000,
    at: (index: number) => {
      const i = index < 0 ? index + times.length : index;
      return i >= 0 && i < times.length ? row(i) : undefined;
    },
  });
}
function routeSeries(buffer: ArrayBuffer, base: number, { offset, count }: Section, name: string): Series<RouteSample> {
  const times = new Int32Array(buffer, base + offset, count), phases = new Uint16Array(buffer, base + offset + count * 4, count);
  ordered(times, name);
  return columnar<RouteSample>(times, i => [times[i] / 1000, phases[i] / 65536]);
}
function telemetrySeries(buffer: ArrayBuffer, base: number, { offset, count }: Section, name: string): Series<TelemetrySample> {
  const start = base + offset;
  const times = new Int32Array(buffer, start, count);
  const speed = new Uint16Array(buffer, start + count * 4, count), rpm = new Uint16Array(buffer, start + count * 6, count);
  const throttle = new Uint8Array(buffer, start + count * 8, count), packed = new Uint8Array(buffer, start + count * 9, count);
  ordered(times, name);
  return columnar<TelemetrySample>(times, i => {
    const gear = packed[i] & 15, brake = packed[i] >> 4;
    return [times[i] / 1000, speed[i] === 0xffff ? null : speed[i], throttle[i] === 0xff ? null : throttle[i],
      brake === 0 || brake === 1 ? brake : null, gear === 15 ? null : gear, rpm[i] === 0xffff ? null : rpm[i]];
  });
}

/** A whole race as typed-array views over one buffer: no per-sample parsing, no chunks to stream. */
export function parseRaceFile(source: ArrayBuffer): ReplayDataset {
  const view = new DataView(source);
  if (view.byteLength < 8 || view.getUint32(0, true) !== MAGIC) fail('not a VRP1 file');
  const headerBytes = view.getUint32(4, true);
  if (8 + headerBytes > view.byteLength) fail('truncated header');
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(source, 8, headerBytes)));
  const base = Math.ceil((8 + headerBytes) / 4) * 4, available = view.byteLength - base;
  if (!Array.isArray(header?.drivers)) fail('drivers');
  for (const driver of header.drivers) {
    driver.route = routeSeries(source, base, section(driver.route, ROUTE_BYTES, available, `${driver.number} route`), `${driver.number} route`);
    driver.telemetry = telemetrySeries(source, base, section(driver.telemetry, TELEMETRY_BYTES, available, `${driver.number} telemetry`), `${driver.number} telemetry`);
  }
  return parseReplayDataset(header);
}
