// js/world/solids.js (P3-13a): collision footprints of the big land objects the player used to walk through: buttes, spires,
// the three near mesas, Maze hill, the ranch (house, barn, windmill, corral fence), the Ghost Nation tipis, the two far cabins
// and the trestle piers. Pure data (no three.js scene): shapes are collide.js shapes {kind, cx, cz, ...} with a finite `top`
// well above jump height, so nothing can be hopped onto and nothing is ever treated as ground.
// solidsForChunk(cx, cz, bounds) is the chunks.js colliderSource: each solid is owned by the chunk holding its centre, so it
// lives in the 32 m collider register only while that chunk is loaded and collide.js only scans the ones near the player.
import { BUTTES, NEAR_MESAS, LANDMARKS, CROSSINGS, trackPath } from "./biome-data.js";
import { heightAt } from "./height.js";
import { rng } from "./biome-kit.js";
import { wave2Colliders } from "./landmarks/wave2-data.js";
import { mesaRects } from "./landmarks/mesa-plan.js";
import { MAZE_HILL } from "./landmarks/maze-hill.js";

const TALL = 30; // m above the rock/roof top: finite, but far above any jump
const BUTTE_INSET = 0.84; // butte(): ring radius is r * (0.86..1.14) at ground level, so 0.84 r always touches rock
const MESA_INSET = 0.84;

const circle = (id, x, z, r, h) => ({ id, kind: "circle", cx: x, cz: z, r, top: heightAt(x, z) + h + TALL });
// box(): world = R(yaw) * local; layout.distanceToCollider uses R(-rot), so rot = -yaw
const rect = (id, x, z, w, d, yaw, h) => ({ id, kind: "rect", cx: x, cz: z, rot: -yaw, hw: w / 2, hd: d / 2, top: heightAt(x, z) + h + TALL });
const post = (id, x, z, r, h) => circle(id, x, z, r, h);

function nearestDir(path, x, z) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < path.length; i++) { const d = Math.hypot(path[i][0] - x, path[i][1] - z); if (d < bd) { bd = d; bi = i; } }
  const a = path[Math.max(0, bi - 1)], b = path[Math.min(path.length - 1, bi + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

function build() {
  const out = [];
  for (const b of BUTTES) out.push(circle("solid:" + b.id, b.x, b.z, b.r * BUTTE_INSET * (b.kind === "spire" ? 0.95 : 1), b.h));
  for (const b of NEAR_MESAS) out.push(circle("solid:" + b.id, b.x, b.z, b.r * MESA_INSET, b.h));
  const R = LANDMARKS.ranch, h = R.house, ba = R.barn, w = R.windmill, c = R.corral;
  out.push(rect("solid:ranch-house", h.x, h.z, h.w, h.d, 0, h.h));
  out.push(rect("solid:ranch-barn", ba.x, ba.z, ba.w, ba.d, ba.rot, ba.h));
  out.push(circle("solid:ranch-windmill", w.x, w.z, 1.6, w.h));
  const n = 16; // corral fence: 16 posts, one span left open as the gate
  for (let i = 1; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    out.push({ id: "solid:ranch-corral:" + i, kind: "capsule", ax: c.x + c.r * Math.cos(a0), az: c.z + c.r * Math.sin(a0), bx: c.x + c.r * Math.cos(a1), bz: c.z + c.r * Math.sin(a1), r: 0.25, top: heightAt(c.x, c.z) + 1.7 + TALL });
  }
  const C = LANDMARKS.camp;
  for (let i = 0; i < C.tipis; i++) {
    const a = (i / C.tipis) * Math.PI * 2 + 0.3;
    out.push(circle("solid:camp-tipi:" + i, C.x + C.r * Math.cos(a), C.z + C.r * Math.sin(a), 2.8, 6));
  }
  const H = LANDMARKS.mazeHill;
  out.push(circle("solid:maze-hill", H.x, H.z, H.r * 0.93, H.h)); // base radius H.r; the climb is steep and the top is not a place to stand
  out.push(rect("solid:maze-table", ...MAZE_HILL.pedestal, 1.4, 1.4, 0, 0.7)); // match the toy table; its sides remain within the 6 m E-prompt radius
  LANDMARKS.cabins.forEach((cb, i) => out.push(rect("solid:" + cb.id, cb.x, cb.z, 4.4, 3.4, rng(5000 + i)() * 3, 4)));
  for (const m of mesaRects()) out.push(rect(m.id, m.x, m.z, m.w, m.d, 0, m.h)); // the Mesa lab: walls and furniture; the glass entrance and the office door are gaps
  const X = CROSSINGS.trestle, [dx, dz] = nearestDir(trackPath, X.x, X.z), m = Math.round(X.len / 5);
  for (let i = -m / 2; i <= m / 2; i++) for (const side of [-1.9, 1.9]) {
    out.push(post("solid:trestle:" + i + ":" + side, X.x + dx * i * 5 - dz * side, X.z + dz * i * 5 + dx * side, 0.4, 5));
  }
  for (const c of wave2Colliders()) { // P3-17: Pariah, Las Mudas, Fort Forlorn Hope, the overlook, the Ghost Nation watchers and plaque
    if (c.kind === "rect") out.push(rect(c.id, c.x, c.z, c.w, c.d, c.yaw, c.h));
    else if (c.kind === "circle") out.push(circle(c.id, c.x, c.z, c.r, c.h));
    else out.push({ id: c.id, kind: "capsule", ax: c.x0, az: c.z0, bx: c.x1, bz: c.z1, r: c.r, top: heightAt((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2) + c.h + TALL });
  }
  return out;
}

const ALL = Object.freeze(build().map(Object.freeze));
/** Every solid (frozen shapes). */
export const allSolids = () => ALL;

/** chunks.js colliderSource: the solids whose centre lies in this chunk. */
export function solidsForChunk(cx, cz, b) {
  const out = [];
  for (const s of ALL) {
    const x = s.kind === "capsule" ? (s.ax + s.bx) / 2 : s.cx, z = s.kind === "capsule" ? (s.az + s.bz) / 2 : s.cz;
    if (x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1) out.push(s);
  }
  return out;
}
