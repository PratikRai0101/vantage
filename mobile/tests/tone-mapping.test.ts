import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { acesFilmic, clearColorBeforeAces } from '../src/scene/tone-mapping';
import { themeConfig } from '../src/theme/config';

const bytes = (color: THREE.Color) => { const s = color.clone().convertLinearToSRGB(); return [s.r, s.g, s.b].map(v => Math.round(v * 255)); };

test('tone mapping reproduces the near-black iOS viewport that was captured', () => {
  assert.deepEqual(bytes(acesFilmic(new THREE.Color('#101719'))), [3, 7, 8]);
});
test('corrected clear colour displays the exact app background in both themes', () => {
  const background = themeConfig.system.background;
  assert.ok(typeof background === 'object');
  for (const hex of [background.dark, background.light, '#808080']) {
    assert.deepEqual(bytes(acesFilmic(clearColorBeforeAces(hex))), bytes(new THREE.Color(hex)), hex);
  }
});
