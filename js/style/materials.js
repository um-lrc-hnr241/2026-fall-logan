// js/style/materials.js (WP4a): the night look's materials (02 decisions 2, 11).
// One shared vertex-colour toon material draws every merged chunk; glow() is unlit and ignores tone mapping.
import * as THREE from "three";

/** Palette (02). Hex numbers, so tests can read them without three. */
export const PAL = Object.freeze({
  sky: 0x0a0f1f, horizon: 0x27345a, stars: 0xe8ecff, moon: 0xf3ead2, fog: 0x1f2a4a,
  mesa: [0x1d2238, 0x191e33, 0x151a2c],
  ground: 0x3a3140, road: 0x2f2a36, boardwalk: 0x4a3426, wood: 0x5a4030, cactus: 0x2f4a3a,
  walls: [0x5e4e52, 0x4f5f7a, 0x7a6446, 0x4f6b58, 0x6a5878, 0x766257],
  teal: 0x3f6e72, pink: 0x8a5b6e, grey: 0x6a6e7c, brown: 0x6a4a36, white: 0xb8c0d6,
  trim: 0x9aa3bc, roof: 0x2a2230, door: 0x1a1210, shutter: 0x3a3044, darkPane: 0x141a2e, rim: 0x9fb0d8,
  litWindow: 0xffc46b, litDoor: 0xffb050, pool: 0xffb050, signBoard: 0x2a1e16, signText: 0xffc062,
  comingWall: 0x565868, comingShutter: 0x2d2d38, comingPlate: 0x2a2a33, comingText: 0xc4c4d0, comingStrip: 0x5a5a66,
  churchWall: 0xb8c0d6, churchRoof: 0x2a2230, cross: 0x7a2a1f, rose: 0xffc062, roseComing: 0x3a3a44,
});

/** Rail colour: TERRAIN.rail (0x9aa0b0) saturates to a glowing white line under the night rig. */
export const RAIL_NIGHT = 0x4a4e5c;

/** town.json colour names -> wall hex. Cycle colours first, then the extra keys. */
export const WALL_COLORS = Object.freeze({
  red: PAL.walls[0], blue: PAL.walls[1], yellow: PAL.walls[2], green: PAL.walls[3], purple: PAL.walls[4], orange: PAL.walls[5],
  teal: PAL.teal, pink: PAL.pink, grey: PAL.grey, brown: PAL.brown, white: PAL.white,
});
export function wallColor(name) {
  return WALL_COLORS[name] ?? PAL.walls[0];
}

let gradient = null;
/** Lifted 3-band gradient [96,176,255], Nearest (02 decision 2). */
export function toonGradient() {
  if (!gradient) {
    gradient = new THREE.DataTexture(new Uint8Array([96, 176, 255]), 3, 1, THREE.RedFormat);
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
  }
  return gradient;
}

const toonCache = new Map();
/** Cached MeshToonMaterial. `toon()` with no colour is the shared vertex-colour material every chunk uses. */
export function toon(color) {
  const key = color === undefined ? "vc" : color;
  let m = toonCache.get(key);
  if (!m) {
    m = color === undefined
      ? new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() })
      : new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
    toonCache.set(key, m);
  }
  return m;
}

const glowCache = new Map();
/** Unlit emissive material. `glow()` with no colour reads vertex colours (the merged windowGlow mesh). */
export function glow(color) {
  const key = color === undefined ? "vc" : color;
  let m = glowCache.get(key);
  if (!m) {
    m = color === undefined
      ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
      : new THREE.MeshBasicMaterial({ color, toneMapped: false });
    glowCache.set(key, m);
  }
  return m;
}
