import * as THREE from 'three';

/** Shared by both render backends so the platforms cannot drift apart. */
export const SCENE_EXPOSURE = 1.08;

// three's ACESFilmicToneMapping (ShaderChunk and TSL use the same fit). Row-major.
const ACES_IN = new THREE.Matrix3(.59719, .35458, .04823, .07600, .90834, .01566, .02840, .13383, .83777);
const ACES_OUT = new THREE.Matrix3(1.60475, -.53108, -.07367, -.10208, 1.10813, -.00605, -.00327, -.07276, 1.07602);
const ACES_IN_INVERSE = ACES_IN.clone().invert();
const ACES_OUT_INVERSE = ACES_OUT.clone().invert();

/** Linear scene colour → linear display colour, as the GPU output pass computes it. */
export function acesFilmic(color: THREE.Color, exposure = SCENE_EXPOSURE): THREE.Color {
  const v = new THREE.Vector3(color.r, color.g, color.b).multiplyScalar(exposure / .6).applyMatrix3(ACES_IN);
  const fit = (x: number) => (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081);
  v.set(fit(v.x), fit(v.y), fit(v.z)).applyMatrix3(ACES_OUT);
  return new THREE.Color().setRGB(clamp01(v.x), clamp01(v.y), clamp01(v.z), THREE.LinearSRGBColorSpace);
}

/**
 * three's WebGPU renderer tone-maps the whole frame, clear colour included; its WebGL
 * renderer does not. Feed WebGPU the colour that tone mapping turns back into `display`,
 * otherwise the 3D viewport sits in a near-black box inside the app's background.
 */
export function clearColorBeforeAces(display: THREE.ColorRepresentation, exposure = SCENE_EXPOSURE): THREE.Color {
  const target = new THREE.Color(display);
  const v = new THREE.Vector3(target.r, target.g, target.b).applyMatrix3(ACES_OUT_INVERSE);
  // Solve y = (x² + .0245786x - .000090537) / (.983729x² + .432951x + .238081) for x ≥ 0.
  const solve = (y: number) => {
    const a = 1 - .983729 * y, b = .0245786 - .4329510 * y, c = -.000090537 - .238081 * y;
    return (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
  };
  v.set(solve(v.x), solve(v.y), solve(v.z)).applyMatrix3(ACES_IN_INVERSE).multiplyScalar(.6 / exposure);
  return new THREE.Color().setRGB(v.x, v.y, v.z, THREE.LinearSRGBColorSpace);
}
function clamp01(value: number) { return Math.min(1, Math.max(0, value)); }
