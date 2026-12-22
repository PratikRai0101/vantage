import test from "node:test";
import assert from "node:assert/strict";
import { colorDistance, contrast, traceColors } from "../src/components/trace-colors";
import { themeConfig } from "../src/theme/config";
import { replayData } from "../src/state/fixture";

test("every recorded driver pair gets two legible, distinguishable traces in both themes", () => {
  const { background, text } = themeConfig.system;
  assert.ok(typeof background === "object" && typeof text === "object");
  for (const theme of ["dark", "light"] as const) for (const a of replayData.drivers) for (const b of replayData.drivers) {
    if (a === b) continue;
    const pair = traceColors(a.color, b.color, background[theme], text[theme]);
    const name = `${theme} ${a.code}/${b.code} ${pair}`;
    assert.ok(colorDistance(pair[0], pair[1]) >= 0.12, name);
    for (const color of pair) assert.ok(contrast(color, background[theme]) >= 3, name);
  }
});
test("a distinct comparison driver keeps their team colour instead of selection blue", () => {
  assert.deepEqual(traceColors("#FF8000", "#3671C6", "#101719", "#F1F3EF"), ["#FF8000", "#3671C6"]);
});
