import { teamColor } from "./replay-format";

type Rgb = readonly [number, number, number];
const parse = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const format = (rgb: Rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = parse(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** Oklab distance: equal steps look roughly equally different. */
export function colorDistance(a: string, b: string): number {
  const oklab = (hex: string) => {
    const [r, g, bl] = parse(hex).map(linear);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459085 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const p = oklab(a), q = oklab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
/** Move a team colour toward the text colour only as far as a 3:1 line needs. */
export function legible(hex: string, ground: string, text: string): string {
  const from = parse(hex), to = parse(text);
  for (let step = 0; step <= 10; step++) {
    const mixed = format(from.map((v, i) => v + ((to[i] - v) * step) / 10) as unknown as Rgb);
    if (contrast(mixed, ground) >= 3) return mixed;
  }
  return text;
}
/** Both traces keep team colour; teammates and look-alikes fall back to neutral. */
export function traceColors(
  first: string | null | undefined,
  second: string | null | undefined,
  ground: string,
  text: string,
): readonly [string, string] {
  const a = legible(teamColor(first, text), ground, text);
  const b = legible(teamColor(second, text), ground, text);
  if (colorDistance(a, b) >= 0.12) return [a, b];
  return [a, colorDistance(a, text) >= 0.12 ? text : legible("#808080", ground, text)];
}
