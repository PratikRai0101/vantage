import { upperBound, type Driver } from "@/replay";

/** Telemetry older than this describes nothing (see snapshot in replay/sampling.ts). */
const HOLD_SECONDS = 2;
export type Channel = Readonly<{
  key: string;
  title: string;
  /** Column of a telemetry row. */
  column: 1 | 2 | 3 | 4;
  maximum: number;
  height: number;
  /** Faint guide lines inside the band; the range itself is in the title. */
  marks: readonly number[];
}>;
export const CHANNELS: readonly Channel[] = [
  { key: "speed", title: "SPEED · 0–400 KM/H", column: 1, maximum: 400, height: 132, marks: [200] },
  { key: "throttle", title: "THROTTLE · 0–100%", column: 2, maximum: 100, height: 56, marks: [] },
  { key: "brake", title: "BRAKE · OFF/ON", column: 3, maximum: 1, height: 28, marks: [] },
  { key: "gear", title: "GEAR · 0–8", column: 4, maximum: 8, height: 64, marks: [4] },
];

/**
 * A causal step trace: hold a recorded sample, then jump at the next timestamp.
 * Gaps beyond the freshness limit, and values outside a channel's range, stay blank.
 * `project` maps a recorded time to a 0–1 share of the axis, or null when off it.
 */
export function tracePath(
  driver: Driver | undefined,
  channel: Pick<Channel, "column" | "maximum" | "height">,
  from: number,
  to: number,
  project: (time: number) => number | null,
  width: number,
): string {
  if (!driver?.available || !(to > from) || width <= 0) return "";
  const rows = driver.telemetry;
  const x = (time: number) => {
    const share = project(time);
    return share === null
      ? null
      : (Math.max(0, Math.min(1, share)) * width).toFixed(2);
  };
  let path = "";
  let previousEnd: string | null = null;
  // Start one row early: it may still be held at the left edge.
  for (
    let index = Math.max(0, upperBound(rows, from) - 1);
    index < rows.length;
    index++
  ) {
    const row = rows.at(index)!;
    const time = row[0];
    if (time > to) break;
    const value = row[channel.column];
    const start = Math.max(from, time);
    const end = Math.min(to, rows.at(index + 1)?.[0] ?? to, time + HOLD_SECONDS);
    const left = x(start);
    const right = x(end);
    if (
      value === null ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > channel.maximum ||
      end <= start ||
      left === null ||
      right === null
    ) {
      previousEnd = null;
      continue;
    }
    const y = ((1 - value / channel.maximum) * channel.height).toFixed(2);
    path += `${previousEnd === left ? "L" : "M"}${left},${y}H${right}`;
    previousEnd = right;
  }
  return path;
}
