// js/world/height.js (P3-08): ONE definition of the ground height, the slope and the river. Pure functions, no three.js,
// no DOM, deterministic. World metres, x east, z south. Radii are measured from ORIGIN.
//   flat inside r LIMITS.townR (150); relief ramps up from RELIEF.from to RELIEF.full; a rim gradient lifts the ground
//   over the player limit for r LIMITS.rimFrom..rimTo (900..960), steep enough that terrain.walkable is false on it.
// Nothing renders from this yet (terrain.js keeps its own mesh until P3-10); collide.js and the click ray read it.
import { ORIGIN, RIVER, FORD, LIMITS, RELIEF, riverPath, distToPolyline } from "./biome-data.js";

export const SLOPE_MAX = 0.75; // walkable gradient (rise over run) below this
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

function hash2(ix, iz) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + 1013904223) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = smooth(x - ix), fz = smooth(z - iz);
  return lerp(lerp(hash2(ix, iz), hash2(ix + 1, iz), fx), lerp(hash2(ix, iz + 1), hash2(ix + 1, iz + 1), fx), fz);
}
const fbm = (x, z) => 0.62 * valueNoise(x / 190, z / 190) + 0.28 * valueNoise(x / 85 + 17, z / 85 - 9) + 0.1 * valueNoise(x / 40 - 5, z / 40 + 31);

/** Distance (m) from ORIGIN. */
export const radiusOf = (x, z) => Math.hypot(x - ORIGIN[0], z - ORIGIN[1]);

/** Terrain height y at (x,z). 0 for r <= 150. */
export function heightAt(x, z) {
  const r = radiusOf(x, z);
  if (r <= RELIEF.from) return 0;
  const ramp = smooth(clamp01((r - RELIEF.from) / (RELIEF.full - RELIEF.from)));
  let h = RELIEF.max * ramp * fbm(x, z);
  h *= smooth(clamp01(riverDistance(x, z) / 60)); // the banks level out toward the water
  return h + LIMITS.rimMax * smooth(clamp01((r - LIMITS.rimFrom) / (LIMITS.rimTo - LIMITS.rimFrom)));
}

/** Gradient magnitude (rise over run) by central differences over 1 m. */
export function slopeAt(x, z, h = 0.5) {
  const gx = (heightAt(x + h, z) - heightAt(x - h, z)) / (2 * h);
  const gz = (heightAt(x, z + h) - heightAt(x, z - h)) / (2 * h);
  return Math.hypot(gx, gz);
}

/** Distance (m) from (x,z) to the river centre line. */
export const riverDistance = (x, z) => distToPolyline(riverPath, x, z);

/** River width (m) at (x,z): widthNear at r 150, widthFar from r 900. */
export const riverWidthAt = (x, z) => lerp(RIVER.widthNear, RIVER.widthFar, clamp01((radiusOf(x, z) - LIMITS.townR) / (LIMITS.rimFrom - LIMITS.townR)));

/** True where the river can be waded: within FORD.halfLen of a ford centre. */
export const isFord = (x, z) => FORD.at.some((p) => Math.hypot(x - p[0], z - p[1]) <= FORD.halfLen);

/**
 * terrain.walkable: gradient < 0.75, not in the water (riverDistance > width * 0.5) unless at a ford, and inside the
 * radius `limit` (default LIMITS.player). Pure; collide.js takes `{ walkable }` as area.terrain.
 */
export function walkable(x, z, limit = LIMITS.player) {
  if (radiusOf(x, z) >= limit) return false;
  if (slopeAt(x, z) >= SLOPE_MAX) return false;
  return riverDistance(x, z) > riverWidthAt(x, z) * 0.5 || isFord(x, z);
}

export const terrain = Object.freeze({ walkable });
