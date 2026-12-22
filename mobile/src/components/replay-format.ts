import type { DriverSnapshot } from "@/replay";
export function numberText(
  value: number | null | undefined,
  suffix = "",
): string {
  return value == null || !Number.isFinite(value)
    ? "—"
    : `${Math.round(value)}${suffix}`;
}
export function ageText(age: number | null | undefined): string {
  return age == null || !Number.isFinite(age)
    ? "No source sample"
    : `${Math.max(0, age).toFixed(1)}s old`;
}
export function lapTime(duration: number | null | undefined): string {
  if (duration == null || !Number.isFinite(duration) || duration < 0)
    return "—";
  const ms = Math.round(duration * 1000);
  return `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(3).padStart(6, "0")}`;
}
/** Compound and laps on the set; either half may be missing from the recording. */
export function tyreText(
  compound: string | null | undefined,
  laps: number | null,
): string {
  if (!compound) return "—";
  if (laps === null) return compound;
  return laps === 0
    ? `${compound} NEW`
    : `${compound} ${laps} LAP${laps === 1 ? "" : "S"}`;
}
/** Null means the recording has no pit data, so nothing is claimed. */
export function stopsText(stops: number | null): string | null {
  if (stops === null) return null;
  return stops === 0 ? "NO STOPS" : `${stops} STOP${stops === 1 ? "" : "S"}`;
}
export function brakeText(value: DriverSnapshot["brake"]): string {
  return value === 1 ? "On" : value === 0 ? "Off" : "—";
}
export function teamColor(
  color: string | null | undefined,
  fallback: string,
): string {
  return color && /^#?[0-9a-f]{6}$/i.test(color)
    ? `#${color.replace("#", "")}`
    : fallback;
}
