// js/world/chunks.js (P3-10a): terrain chunk system. NOT wired into the app yet (P3-10b does that).
// 128 m square chunks on a grid anchored at ORIGIN. Three LOD rings by Chebyshev chunk distance d from the player's
// chunk: ring 0 (d<=1), ring 1 (d<=3), ring 2 (beyond); grid segments per side come from perf/tiers.js CHUNK_TIERS.
// Each chunk mesh is chunk-local (mesh.position = chunk corner) with a 2 m skirt on every edge to hide LOD cracks.
// The ground is height.js heightAt sampled on the chunk grid; groundAt() interpolates the BUILT triangles (fixed
// diagonal b-c per cell), so it equals what a ray hits on the mesh. Inside r 150 heightAt is 0, so the town ground is flat.
import * as THREE from "three";
import { ORIGIN, TERRAIN } from "./biome-data.js";
import { toonGradient } from "../style/materials.js";
import { heightAt } from "./height.js";
import { chunkSettings } from "../perf/tiers.js";
import { trailWeightAt } from "./trails.js";

export const CHUNK_SIZE = 128;
export const SKIRT = 2;
export const RING_EDGES = Object.freeze([1, 3]); // ring 0: d<=1, ring 1: d<=3, ring 2: rest
export const ringOf = (d) => (d <= RING_EDGES[0] ? 0 : d <= RING_EDGES[1] ? 1 : 2);
export const OVERVIEW_RADIUS = 5, OVERVIEW_SEGMENTS = 12; // update(..., "overview"): 121 chunks of at most 288 triangles (reaches r ~700 so the horizon is land, not sky)
export const chunkIndex = (v, axis) => Math.floor((v - ORIGIN[axis]) / CHUNK_SIZE);
const key = (cx, cz) => cx + "," + cz;

// Night ground colour by radius: the town's dark ground blends to a darker desert over r 150..300, so night out in the land
// is the same night as the town (no visible band at the edge). Day ground colour: the plain desert everywhere (as terrain.js day rig).
const _gc = new THREE.Color(), _dc = new THREE.Color();
const smooth01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const NIGHT_DESERT = 0.62; // night desert brightness factor (hue kept, darker)
function groundRgb(r, out, o) {
  const t = smooth01((r - 150) / 150);
  _gc.set(TERRAIN.ground); _dc.set(TERRAIN.desert).multiplyScalar(NIGHT_DESERT);
  out[o] = _gc.r + (_dc.r - _gc.r) * t; out[o + 1] = _gc.g + (_dc.g - _gc.g) * t; out[o + 2] = _gc.b + (_dc.b - _gc.b) * t;
}
// Worn dirt trails (P3-13b): a dusty tone blended in by trailWeightAt, soft at the edge. Night keeps the same dim factor as the desert.
const TRAIL_DAY = new THREE.Color(0xa88a68), TRAIL_NIGHT = new THREE.Color(0xa88a68).multiplyScalar(0.68);
const TRAIL_STRENGTH = 0.8;
/** Coarse far/overview grids smear a 2 m trail into blotches that lighten whole tiles (the landing view read as patchy ground):
 *  full strength up to soft edge 5 m, fading to nothing by 8 m (vertex spacing ~6.7 m). */
export const trailFade = (edge) => Math.min(1, Math.max(0, (8 - edge) / 3));
function paintTrail(x, z, out, o, night, edge = 2.5) {
  const w = trailWeightAt(x, z, edge) * TRAIL_STRENGTH * trailFade(edge);
  if (w <= 0) return;
  const c = night ? TRAIL_NIGHT : TRAIL_DAY;
  out[o] += (c.r - out[o]) * w; out[o + 1] += (c.g - out[o + 1]) * w; out[o + 2] += (c.b - out[o + 2]) * w;
}
/** Hex colour of the chunk ground at (x, z) for a rig ("night" | "day"), the same values buildChunkGeometry writes. */
export function groundColorAt(x, z, rig = "night") {
  const o = [0, 0, 0];
  if (rig === "day") desertRgb(o, 0); else groundRgb(Math.hypot(x - ORIGIN[0], z - ORIGIN[1]), o, 0);
  paintTrail(x, z, o, 0, rig !== "day");
  return new THREE.Color().setRGB(o[0], o[1], o[2]).getHex();
}
function desertRgb(out, o) { _dc.set(TERRAIN.desert); out[o] = _dc.r; out[o + 1] = _dc.g; out[o + 2] = _dc.b; }

/** The shared chunk material: toon, vertex colours, pushed back in depth so the town ground (r < 150) always wins. */
export function createChunkMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
  m.polygonOffset = true; m.polygonOffsetFactor = 2; m.polygonOffsetUnits = 2;
  return m;
}

/**
 * Build one chunk's geometry. n = segments per side. Returns BufferGeometry (position, normal, index) in chunk-local
 * coordinates; top grid vertex (i,j) is index j*(n+1)+i, followed by 4*(n+1) skirt bottom vertices.
 * Normals come from a 1-cell margin of heightAt samples so they match across chunk borders and LOD-equal neighbours.
 */
export function buildChunkGeometry(cx, cz, n) {
  const x0 = ORIGIN[0] + cx * CHUNK_SIZE, z0 = ORIGIN[1] + cz * CHUNK_SIZE, m = n + 3, step = CHUNK_SIZE / n;
  const hs = new Float64Array(m * m); // sample (i,j) -> hs[(j+1)*m + (i+1)], i,j in -1..n+1
  for (let j = -1; j <= n + 1; j++) {
    const z = z0 + (j * CHUNK_SIZE) / n;
    for (let i = -1; i <= n + 1; i++) hs[(j + 1) * m + i + 1] = heightAt(x0 + (i * CHUNK_SIZE) / n, z);
  }
  const edge = Math.max(2.5, 1.2 * step); // trail soft edge widens with vertex spacing so far LODs show a soft band, not dashes
  const w = n + 1, nTop = w * w, nSk = 4 * w;
  const pos = new Float32Array((nTop + nSk) * 3), nor = new Float32Array((nTop + nSk) * 3), col = new Float32Array((nTop + nSk) * 3), day = new Float32Array((nTop + nSk) * 3);
  const H = (i, j) => hs[(j + 1) * m + i + 1];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const v = (j * w + i) * 3, gx = (H(i + 1, j) - H(i - 1, j)) / (2 * step), gz = (H(i, j + 1) - H(i, j - 1)) / (2 * step);
      const inv = 1 / Math.hypot(gx, 1, gz);
      pos[v] = i * step; pos[v + 1] = H(i, j); pos[v + 2] = j * step;
      const wx = x0 + pos[v], wz = z0 + pos[v + 2];
      groundRgb(Math.hypot(wx - ORIGIN[0], wz - ORIGIN[1]), col, v);
      desertRgb(day, v);
      paintTrail(wx, wz, col, v, true, edge); paintTrail(wx, wz, day, v, false, edge);
      nor[v] = -gx * inv; nor[v + 1] = inv; nor[v + 2] = -gz * inv;
    }
  }
  const idx = new Uint32Array(n * n * 6 + n * 4 * 6);
  let t = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
      idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d;
    }
  }
  // skirts: edge lists ordered so the triangles face outward (north i up, south i down, west j down, east j up)
  const edges = [];
  const north = [], south = [], west = [], east = [];
  for (let k = 0; k <= n; k++) { north.push(k); south.push(n * w + n - k); west.push((n - k) * w); east.push(k * w + n); }
  edges.push(north, south, west, east);
  let sv = nTop;
  for (const e of edges) {
    const base = sv;
    for (const top of e) {
      const s = sv * 3, tp = top * 3;
      pos[s] = pos[tp]; pos[s + 1] = pos[tp + 1] - SKIRT; pos[s + 2] = pos[tp + 2];
      nor[s] = nor[tp]; nor[s + 1] = nor[tp + 1]; nor[s + 2] = nor[tp + 2];
      col[s] = col[tp]; col[s + 1] = col[tp + 1]; col[s + 2] = col[tp + 2];
      day[s] = day[tp]; day[s + 1] = day[tp + 1]; day[s + 2] = day[tp + 2];
      sv++;
    }
    for (let k = 0; k < n; k++) {
      const t0 = e[k], t1 = e[k + 1], b0 = base + k, b1 = base + k + 1;
      idx[t++] = t0; idx[t++] = t1; idx[t++] = b0; idx[t++] = t1; idx[t++] = b1; idx[t++] = b0;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("colorNight", new THREE.BufferAttribute(col, 3));
  g.setAttribute("colorDay", new THREE.BufferAttribute(day, 3));
  g.setAttribute("color", g.getAttribute("colorNight"));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.userData = { cx, cz, n };
  return g;
}

/** Triangles of a chunk with n segments: surface 2n^2 plus skirts 8n. */
export const triCount = (n) => 2 * n * n + 8 * n;

// ---------------------------------------------------------------- collider register + 32 m spatial hash
function boundsOf(c) { // same circumscribed circles as controls/collide.js
  if (c.kind === "circle") return { x: c.cx, z: c.cz, r: c.r };
  if (c.kind === "capsule") return { x: (c.ax + c.bx) / 2, z: (c.az + c.bz) / 2, r: Math.hypot(c.bx - c.ax, c.bz - c.az) / 2 + c.r };
  return { x: c.cx, z: c.cz, r: Math.hypot(c.hw, c.hd) };
}
/**
 * Add/remove colliders by id; near(x,z,r) returns the colliders whose bounding circle is within r (+0.05, as
 * collide.js near()), in insertion order, from a 32 m cell hash. nearLinear() is the reference scan (same result).
 */
export function createColliderRegister(cell = 32) {
  const entries = new Map(); // id -> {c,b,seq,cells}
  const grid = new Map();
  let seq = 0;
  const cellsOf = (b) => {
    const out = [], x0 = Math.floor((b.x - b.r) / cell), x1 = Math.floor((b.x + b.r) / cell), z0 = Math.floor((b.z - b.r) / cell), z1 = Math.floor((b.z + b.r) / cell);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) out.push(i + "," + j);
    return out;
  };
  const hit = (e, x, z, r) => Math.hypot(x - e.b.x, z - e.b.z) <= e.b.r + r + 0.05;
  const seenScratch = new Set(), hitScratch = [];
  const bySeq = (p, q) => p.seq - q.seq;
  const reg = {
    add(id, c) {
      if (entries.has(id)) reg.remove(id);
      const b = boundsOf(c), e = { c, b, seq: seq++, cells: cellsOf(b) };
      entries.set(id, e);
      for (const k of e.cells) { let a = grid.get(k); if (!a) grid.set(k, (a = new Set())); a.add(e); }
    },
    remove(id) {
      const e = entries.get(id);
      if (!e) return false;
      for (const k of e.cells) { const a = grid.get(k); if (a) { a.delete(e); if (!a.size) grid.delete(k); } }
      return entries.delete(id);
    },
    has: (id) => entries.has(id),
    get size() { return entries.size; },
    near(x, z, r = 0) {
      const seen = new Set(), out = [], reach = r + 0.05;
      const x0 = Math.floor((x - reach) / cell), x1 = Math.floor((x + reach) / cell), z0 = Math.floor((z - reach) / cell), z1 = Math.floor((z + reach) / cell);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const a = grid.get(i + "," + j);
        if (a) for (const e of a) if (!seen.has(e)) { seen.add(e); if (hit(e, x, z, r)) out.push(e); }
      }
      return out.sort((p, q) => p.seq - q.seq).map((e) => e.c);
    },
    /** Like near() but fills the caller's `out` (cleared first, no per-call arrays) and returns it. */
    nearInto(x, z, r, out) {
      seenScratch.clear(); hitScratch.length = 0; out.length = 0;
      const reach = r + 0.05;
      const x0 = Math.floor((x - reach) / cell), x1 = Math.floor((x + reach) / cell), z0 = Math.floor((z - reach) / cell), z1 = Math.floor((z + reach) / cell);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const a = grid.get(i + "," + j);
        if (a) for (const e of a) if (!seenScratch.has(e)) { seenScratch.add(e); if (hit(e, x, z, r)) hitScratch.push(e); }
      }
      if (hitScratch.length > 1) hitScratch.sort(bySeq);
      for (let i = 0; i < hitScratch.length; i++) out.push(hitScratch[i].c);
      return out;
    },
    nearLinear(x, z, r = 0) {
      return [...entries.values()].filter((e) => hit(e, x, z, r)).sort((p, q) => p.seq - q.seq).map((e) => e.c);
    },
    all: () => [...entries.values()].sort((p, q) => p.seq - q.seq).map((e) => e.c),
  };
  return reg;
}

// ---------------------------------------------------------------- the chunk manager
/**
 * createChunks({material, colliderSource, maxBuilds}) -> {group, update, groundAt, colliders, stats, dispose, chunks}
 *  group: THREE.Group the caller adds to the scene. material: shared, never disposed here.
 *  colliderSource(cx, cz, bounds{x0,z0,x1,z1}) -> [{id?, ...collider}] optional, called on load; removed on unload.
 *  maxBuilds: cap on chunk builds per update (nearest first); default unlimited.
 */
export function createChunks({ material = createChunkMaterial(), colliderSource = null, maxBuilds = Infinity, budgetMs = Infinity } = {}) {
  const group = new THREE.Group();
  group.name = "terrain-chunks";
  const loaded = new Map(); // key -> {cx,cz,n,mesh,geom,heights,colIds}
  const colliders = createColliderRegister(32);
  const stats = { loaded: 0, tris: 0, built: 0, disposed: 0, lastBuildMs: 0 };
  let rig = "night";
  const paint = (g) => g.setAttribute("color", g.getAttribute(rig === "day" ? "colorDay" : "colorNight"));
  /** Day / night ground colours: re-points `color` on every loaded chunk (and on later builds); no material change. */
  function setRig(name) { rig = name === "day" ? "day" : "night"; for (const c of loaded.values()) paint(c.geom); }

  function unload(c) {
    group.remove(c.mesh);
    c.geom.dispose();
    for (const id of c.colIds) colliders.remove(id);
    loaded.delete(key(c.cx, c.cz));
    stats.disposed++;
  }
  function load(cx, cz, n) {
    const t0 = performance.now();
    const geom = buildChunkGeometry(cx, cz, n);
    paint(geom);
    const mesh = new THREE.Mesh(geom, material);
    mesh.position.set(ORIGIN[0] + cx * CHUNK_SIZE, 0, ORIGIN[1] + cz * CHUNK_SIZE);
    mesh.name = "chunk " + key(cx, cz);
    mesh.userData.noOutline = true; mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.updateMatrixWorld();
    group.add(mesh);
    const c = { cx, cz, n, mesh, geom, heights: geom.attributes.position.array, colIds: [] };
    if (colliderSource) {
      const x0 = mesh.position.x, z0 = mesh.position.z;
      (colliderSource(cx, cz, { x0, z0, x1: x0 + CHUNK_SIZE, z1: z0 + CHUNK_SIZE }) || []).forEach((col, k) => {
        const id = col.id != null ? col.id : "chunk:" + key(cx, cz) + ":" + k;
        colliders.add(id, col); c.colIds.push(id);
      });
    }
    loaded.set(key(cx, cz), c);
    stats.built++; stats.lastBuildMs = performance.now() - t0;
    return c;
  }
  function recount() {
    stats.loaded = loaded.size;
    let t = 0;
    for (const c of loaded.values()) t += triCount(c.n);
    stats.tris = t;
  }

  /**
   * Load/unload/re-LOD so exactly the chunks within chunkRadius of (playerX, playerZ) exist. Returns stats.
   * view "overview" (landing / map / fly-up: the camera is 100 m up and nobody walks) keeps a small, coarse set
   * (OVERVIEW_RADIUS chunks, OVERVIEW_SEGMENTS per side) so a page that is only being looked at does not draw ~250k
   * triangles every frame; "walk" (default) is the full tier set and re-LODs on the next call.
   */
  function update(playerX, playerZ, tier = "high", view = "walk") {
    const s = chunkSettings(tier), overview = view === "overview";
    const chunkRadius = overview ? Math.min(s.chunkRadius, OVERVIEW_RADIUS) : s.chunkRadius;
    const lod = overview ? s.lod.map((n) => Math.min(n, OVERVIEW_SEGMENTS)) : s.lod;
    const pcx = chunkIndex(playerX, 0), pcz = chunkIndex(playerZ, 1);
    const want = new Map();
    for (let dz = -chunkRadius; dz <= chunkRadius; dz++) for (let dx = -chunkRadius; dx <= chunkRadius; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dz));
      want.set(key(pcx + dx, pcz + dz), { cx: pcx + dx, cz: pcz + dz, n: lod[ringOf(d)], d });
    }
    for (const c of [...loaded.values()]) {
      const w = want.get(key(c.cx, c.cz));
      if (!w || w.n !== c.n) unload(c);
    }
    const todo = [...want.values()].filter((w) => !loaded.has(key(w.cx, w.cz))).sort((a, b) => a.d - b.d);
    const tb = performance.now(); // budgetMs: stop building once this call has used its time (at least one build), so a slow GPU/CPU keeps rendering
    for (let k = 0; k < todo.length && k < maxBuilds; k++) { if (k > 0 && performance.now() - tb > budgetMs) break; load(todo[k].cx, todo[k].cz, todo[k].n); }
    recount();
    return stats;
  }

  /** Ground y at (x,z) from the built triangles of the loaded chunk; heightAt() where no chunk is loaded. */
  function groundAt(x, z) {
    const c = loaded.get(key(chunkIndex(x, 0), chunkIndex(z, 1)));
    if (!c) return heightAt(x, z);
    const n = c.n, w = n + 1, step = CHUNK_SIZE / n, p = c.heights;
    const u = (x - c.mesh.position.x) / step, v = (z - c.mesh.position.z) / step;
    const i = Math.min(n - 1, Math.max(0, Math.floor(u))), j = Math.min(n - 1, Math.max(0, Math.floor(v)));
    const fx = u - i, fz = v - j, a = j * w + i;
    const ha = p[a * 3 + 1], hb = p[(a + 1) * 3 + 1], hc = p[(a + w) * 3 + 1], hd = p[(a + w + 1) * 3 + 1];
    return fx + fz <= 1 ? ha + fx * (hb - ha) + fz * (hc - ha) : hd + (1 - fx) * (hc - hd) + (1 - fz) * (hb - hd);
  }

  function dispose() { for (const c of [...loaded.values()]) unload(c); recount(); }
  return { group, update, groundAt, setRig, colliders, stats, dispose, chunks: loaded };
}
