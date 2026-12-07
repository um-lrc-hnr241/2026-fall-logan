// js/world/trails.js (P3-13b): worn dirt trails from the town to each landmark, painted into the chunk ground colour only
// (no meshes). TRAILS = seeded, gently curving polylines; trailWeightAt(x, z) = 0..1 blend weight, looked up in a coarse
// spatial grid (no allocation per call, cheap enough for every chunk vertex). Trails are not painted inside the town box
// and never end on the rail track. LANDMARK_SPOTS mirrors data/landmarks.json (a unit test keeps them equal).
import { TRACK, trackPath, riverPath, RIVER, FORD, CROSSINGS, polylineCross, distToPolyline } from "./biome-data.js";

const CROSSING_POINTS = [...FORD.at, [CROSSINGS.bridge.x, CROSSINGS.bridge.z]];

export const GATE = Object.freeze([0, 88]);
export const TOWN_BOX = Object.freeze({ x0: -60, x1: 60, z0: -50, z1: 96 }); // data/town.json town bounds; nothing painted inside
export const TRAIL_CORE = 1.0, TRAIL_EDGE = 2.5; // full weight within CORE of the centre, soft fall to 0 at EDGE (1.5 m soft edge)
export const TRAIL_MAX_EDGE = 12; // widest soft edge a coarse (far LOD) vertex grid may ask for
export const TRAIL_STOP_SHORT = 3; // trails stop this far from the landmark centre
export const LANDMARK_SPOTS = Object.freeze([
  ["dry-well", -40, -40], ["rail-bench", 45, -40], ["escalante", -352, -401], ["maze-hill", 201.5, 173], ["cemetery", -70, -120],
  ["pariah", 430, 254], ["las-mudas", 330, -297], ["fort-forlorn-hope", 610, -484], ["end-of-the-line", 606, 516],
  ["ghost-nation", -565.7, -311.4], ["mesa", -229, -171.5],
]);

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hashId = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const inBox = (x, z) => x > TOWN_BOX.x0 && x < TOWN_BOX.x1 && z > TOWN_BOX.z0 && z < TOWN_BOX.z1;

/** Distance from (x, z) to the rail track polyline (coarse, 5 m samples: good enough to steer trail ends clear of it). */
export function railDistance(x, z) {
  let best = Infinity;
  for (let i = 0; i < trackPath.length; i++) { const d = Math.hypot(trackPath[i][0] - x, trackPath[i][1] - z); if (d < best) best = d; }
  return best;
}

/** Count of 5 m samples along a->b inside the river (half-width + 1 m), ignoring the crossing zones themselves. */
function riverSamples(a, b) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5)); let c = 0;
  for (let k = 0; k <= n; k++) {
    const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n;
    if (CROSSING_POINTS.some((q) => Math.hypot(x - q[0], z - q[1]) <= FORD.halfLen)) continue;
    if (distToPolyline(riverPath, x, z) < RIVER.widthFar / 2 + 1) c++;
  }
  return c;
}

/** Unit normal of the river at its point nearest c, oriented toward the side of point `toward`. */
function riverNormal(c, toward) {
  let bd = Infinity, tx = 1, tz = 0;
  for (let i = 1; i < riverPath.length; i++) {
    const a = riverPath[i - 1], b = riverPath[i], mx = (a[0] + b[0]) / 2 - c[0], mz = (a[1] + b[1]) / 2 - c[1], d = mx * mx + mz * mz;
    if (d < bd) { bd = d; tx = b[0] - a[0]; tz = b[1] - a[1]; }
  }
  const l = Math.hypot(tx, tz) || 1; let nx = -tz / l, nz = tx / l;
  if ((toward[0] - c[0]) * nx + (toward[1] - c[1]) * nz < 0) { nx = -nx; nz = -nz; }
  return [nx, nz];
}

function buildTrail(id, lx, lz) {
  const r = rng(hashId(id));
  // start: the gate for places to the south or far out; otherwise the town-box edge point nearest the landmark
  let sx = GATE[0], sz = GATE[1];
  if (lz < 30) { // nearest point on the box boundary (a landmark inside the box gets pushed out to its nearest edge)
    sx = clamp(lx, TOWN_BOX.x0, TOWN_BOX.x1); sz = clamp(lz, TOWN_BOX.z0, TOWN_BOX.z1);
    const dl = sx - TOWN_BOX.x0, dr = TOWN_BOX.x1 - sx, dt = sz - TOWN_BOX.z0, db = TOWN_BOX.z1 - sz, m = Math.min(dl, dr, dt, db);
    if (m > 0) { if (m === dl) sx = TOWN_BOX.x0; else if (m === dr) sx = TOWN_BOX.x1; else if (m === dt) sz = TOWN_BOX.z0; else sz = TOWN_BOX.z1; }
  }
  // end a little short of the landmark, toward the start; nudge off the rail track if that spot is on it
  let dx = sx - lx, dz = sz - lz; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  let ex = lx + dx * TRAIL_STOP_SHORT, ez = lz + dz * TRAIL_STOP_SHORT;
  for (let k = 0; k < 6 && railDistance(ex, ez) < 6; k++) { ex += dx * 3; ez += dz * 3; }
  const len = Math.hypot(ex - sx, ez - sz), n = Math.max(2, Math.round(len / 60)); // a few midpoints
  const px = -(ez - sz) / len, pz = (ex - sx) / len, amp = Math.min(40, len * 0.08);
  const pts = [[sx, sz]];
  const phase = r() * 6.28;
  for (let i = 1; i < n; i++) {
    const t = i / n, off = Math.sin(t * Math.PI) * amp * (r() * 0.6 + 0.7) * Math.sin(phase + t * 3.1);
    pts.push([sx + (ex - sx) * t + px * off, sz + (ez - sz) * t + pz * off]);
  }
  pts.push([ex, ez]);
  // a trail that cuts the river is re-routed start -> crossing -> end through a ford / the road bridge (waypoints before
  // smoothing): of the crossings take the one with the fewest river-surface samples, then the shortest
  if (pts.some((q, i) => i && polylineCross([pts[i - 1], q], riverPath))) {
    const A = pts[0], B = pts[pts.length - 1], L = 18; // L: step out clear of the widest bank each side of the crossing
    let best = null, bs = Infinity;
    for (const c of CROSSING_POINTS) {
      const [nx, nz] = riverNormal(c, A), p1 = [c[0] + nx * L, c[1] + nz * L], p2 = [c[0] - nx * L, c[1] - nz * L];
      const score = (riverSamples(A, p1) + riverSamples(p2, B)) * 1e4 + Math.hypot(p1[0] - A[0], p1[1] - A[1]) + Math.hypot(p2[0] - B[0], p2[1] - B[1]);
      if (score < bs) { bs = score; best = [p1, [c[0], c[1]], p2]; }
    }
    pts.splice(1, pts.length - 2, ...best);
  }
  // smooth: Chaikin twice, then keep the polyline
  let line = pts;
  for (let pass = 0; pass < 2; pass++) {
    const o = [line[0]];
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1];
      o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    o.push(line[line.length - 1]); line = o;
  }
  return { id, pts: line.map((p) => Object.freeze(p)) };
}
export const TRAILS = Object.freeze(LANDMARK_SPOTS.map(([id, x, z]) => Object.freeze(buildTrail(id, x, z))));

// ---- coarse grid of segments (CSR layout) ----
const CELL = 16, GMIN = -1100, GN = Math.ceil(2200 / CELL);
const segs = []; // flat x0,z0,x1,z1
for (const t of TRAILS) for (let i = 0; i < t.pts.length - 1; i++) segs.push(t.pts[i][0], t.pts[i][1], t.pts[i + 1][0], t.pts[i + 1][1]);
const SEG = new Float64Array(segs), NSEG = SEG.length / 4;
const cellStart = new Int32Array(GN * GN + 1), cellList = (() => {
  const lists = Array.from({ length: GN * GN }, () => []);
  for (let s = 0; s < NSEG; s++) {
    const a = s * 4, minx = Math.min(SEG[a], SEG[a + 2]) - TRAIL_MAX_EDGE, maxx = Math.max(SEG[a], SEG[a + 2]) + TRAIL_MAX_EDGE;
    const minz = Math.min(SEG[a + 1], SEG[a + 3]) - TRAIL_MAX_EDGE, maxz = Math.max(SEG[a + 1], SEG[a + 3]) + TRAIL_MAX_EDGE;
    const i0 = clamp(Math.floor((minx - GMIN) / CELL), 0, GN - 1), i1 = clamp(Math.floor((maxx - GMIN) / CELL), 0, GN - 1);
    const j0 = clamp(Math.floor((minz - GMIN) / CELL), 0, GN - 1), j1 = clamp(Math.floor((maxz - GMIN) / CELL), 0, GN - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) lists[j * GN + i].push(s);
  }
  let tot = 0; for (let c = 0; c < lists.length; c++) { cellStart[c] = tot; tot += lists[c].length; } cellStart[lists.length] = tot;
  const flat = new Int32Array(tot);
  for (let c = 0; c < lists.length; c++) flat.set(lists[c], cellStart[c]);
  return flat;
})();

/** Distance in metres to the nearest trail centre, or Infinity if farther than edge (default TRAIL_EDGE; or inside the town box). No allocation. */
export function trailDistance(x, z, edge = TRAIL_EDGE) {
  if (inBox(x, z)) return Infinity;
  const i = Math.floor((x - GMIN) / CELL), j = Math.floor((z - GMIN) / CELL);
  if (i < 0 || j < 0 || i >= GN || j >= GN) return Infinity;
  const c = j * GN + i;
  let best = edge * edge + 1e-9, found = false;
  for (let k = cellStart[c], e = cellStart[c + 1]; k < e; k++) {
    const a = cellList[k] * 4, ax = SEG[a], az = SEG[a + 1], bx = SEG[a + 2] - ax, bz = SEG[a + 3] - az;
    const l2 = bx * bx + bz * bz;
    let t = l2 > 0 ? ((x - ax) * bx + (z - az) * bz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ux = x - ax - bx * t, uz = z - az - bz * t, d2 = ux * ux + uz * uz;
    if (d2 < best) { best = d2; found = true; }
  }
  return found ? Math.sqrt(best) : Infinity;
}

/** Blend weight 0..1: 1 within TRAIL_CORE of a trail centre, smoothly 0 at `edge` (default TRAIL_EDGE; far chunk LODs pass a wider
 *  edge, 1.2 x their vertex spacing, so a trail narrower than the grid still catches vertices as a soft band, not dashes). */
export function trailWeightAt(x, z, edge = TRAIL_EDGE) {
  if (edge > TRAIL_MAX_EDGE) edge = TRAIL_MAX_EDGE;
  const d = trailDistance(x, z, edge);
  if (d >= edge) return 0;
  if (d <= TRAIL_CORE) return 1;
  const t = (d - TRAIL_CORE) / (edge - TRAIL_CORE);
  return 1 - t * t * (3 - 2 * t);
}
export { TRACK };
