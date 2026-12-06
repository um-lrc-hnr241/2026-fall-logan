// P3-13a: the big land objects are solid, and the world is still reachable. Flood fill at 2 m cells from the town spawn using the
// real collision (town colliders + the solids in the chunk collider register) and the real terrain.walkable.
// SOLIDS=off runs the same test with no solids (the state of main before P3-13a): the "inside a butte" check then fails.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout, PLAYER_RADIUS } from "../../js/world/layout.js";
import { createCollision } from "../../js/controls/collide.js";
import { createColliderRegister } from "../../js/world/chunks.js";
import { allSolids, solidsForChunk } from "../../js/world/solids.js";
import { BUTTES, NEAR_MESAS, ORIGIN, LIMITS, LANDMARKS } from "../../js/world/biome-data.js";
import { heightAt } from "../../js/world/height.js";

const rd = (p) => JSON.parse(readFileSync(new URL("../../" + p, import.meta.url)));
const layout = createLayout(rd("data/town.json"));
const lms = rd("data/landmarks.json").items, stops = rd("data/train.json").stops;
const SOLIDS = process.env.SOLIDS === "off" ? [] : allSolids();
const reg = createColliderRegister(32);
for (const s of SOLIDS) reg.add(s.id, s);
const area = layout.playerArea();
const withReg = (cols) => createCollision(cols, area, { register: () => reg });
const town = withReg(layout.allColliders()), land = withReg([]);
const TOWN_R = 165; // inside this radius use the town colliders and swept segments; outside only the solids and the terrain matter
const CELL = 2, N = Math.ceil(LIMITS.player / CELL) + 2, W = 2 * N + 1;
const cx = (i) => ORIGIN[0] + (i - N) * CELL, cz = (j) => ORIGIN[1] + (j - N) * CELL;
const at = (x, z) => [Math.round((x - ORIGIN[0]) / CELL) + N, Math.round((z - ORIGIN[1]) / CELL) + N];

const seen = new Uint8Array(W * W);
(function fill() {
  const sp = layout.spawn(), [si, sj] = at(sp.x, sp.z);
  const stack = [si * W + sj];
  seen[si * W + sj] = 1;
  while (stack.length) {
    const k = stack.pop(), i = (k / W) | 0, j = k % W, x = cx(i), z = cz(j);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= W || seen[ni * W + nj]) continue;
      const nx = cx(ni), nz = cz(nj), inTown = Math.hypot(nx - ORIGIN[0], nz - ORIGIN[1]) < TOWN_R;
      const ok = inTown ? town.segmentClear({ x, z }, { x: nx, z: nz }, PLAYER_RADIUS, 0) : !land.blocked(nx, nz, PLAYER_RADIUS, 0) && !land.blocked((x + nx) / 2, (z + nz) / 2, PLAYER_RADIUS, 0);
      if (ok) { seen[ni * W + nj] = 1; stack.push(ni * W + nj); }
    }
  }
})();
const reached = (i, j) => i >= 0 && j >= 0 && i < W && j < W && seen[i * W + j] === 1;
export const reachNear = (x, z, r) => {
  const [i, j] = at(x, z), k = Math.ceil(r / CELL) + 1;
  for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) if (reached(i + a, j + b) && Math.hypot(cx(i + a) - x, cz(j + b) - z) <= r) return true;
  return false;
};

test("solids: every landmark approach point is reachable from the gate", () => {
  const lost = lms.filter((m) => !reachNear(m.pos[0], m.pos[1], Math.max(m.radius, 4))).map((m) => m.id);
  assert.deepEqual(lost, []);
});

test("solids: every train halt platform is reachable from the gate", () => {
  const lost = stops.filter((s) => !reachNear(s.x, s.z, 12)).map((s) => s.id);
  assert.deepEqual(lost, []);
});

test("solids: no reachable cell lies inside a butte, spire or mesa footprint", () => {
  const bad = [];
  for (const b of [...BUTTES, ...NEAR_MESAS]) {
    let n = 0;
    const [i0, j0] = at(b.x, b.z), k = Math.ceil(b.r / CELL);
    for (let a = -k; a <= k; a++) for (let c = -k; c <= k; c++) {
      if (Math.hypot(cx(i0 + a) - b.x, cz(j0 + c) - b.z) < b.r * 0.8 && reached(i0 + a, j0 + c)) n++;
    }
    if (n) bad.push(b.id + ":" + n);
  }
  assert.deepEqual(bad, [], "reachable cells inside rock");
});

test("solids: no reachable cell beyond r 905, and reach is still large", () => {
  let far = 0, total = 0;
  for (let i = 0; i < W; i++) for (let j = 0; j < W; j++) if (seen[i * W + j]) { total++; if (Math.hypot(cx(i) - ORIGIN[0], cz(j) - ORIGIN[1]) > LIMITS.player) far++; }
  assert.equal(far, 0);
  assert.ok(total > 50000, "reached cells " + total);
});

test("solids: ranch, camp, cabins, Maze hill and the trestle piers block; doorless buildings stay solid", () => {
  const h = LANDMARKS.ranch.house, b = LANDMARKS.ranch.barn, w = LANDMARKS.ranch.windmill, c = LANDMARKS.camp, m = LANDMARKS.mazeHill;
  for (const [x, z] of [[h.x, h.z], [b.x, b.z], [w.x, w.z], [m.x, m.z], ...LANDMARKS.cabins.map((q) => [q.x, q.z])]) assert.ok(land.blocked(x, z, PLAYER_RADIUS, 0), x + "," + z);
  assert.ok(allSolids().filter((s) => s.id.startsWith("solid:camp-tipi")).length === c.tipis);
  assert.ok(allSolids().some((s) => s.id.startsWith("solid:trestle")));
  assert.ok(SOLIDS.length === 0 || allSolids().every((s) => Number.isFinite(s.top) && s.top > heightAt(s.cx ?? s.ax, s.cz ?? s.az) + 25), "finite, tall tops");
});

test("solids: walking at a butte stops at the face; the register scans few colliders; every solid is owned by one chunk", () => {
  const b = BUTTES[0]; // F1
  const x0 = b.x + b.r * 2, z0 = b.z;
  let p = { x: x0, z: z0 }, hit = false;
  for (let i = 0; i < 1000 && !hit; i++) { const q = land.move(p.x, p.z, -0.1, 0, PLAYER_RADIUS, 0); hit = q.hit; p = q; }
  const d = Math.hypot(p.x - b.x, p.z - b.z);
  assert.ok(hit && d > b.r * 0.84 && d < b.r * 0.84 + 1.2, "stopped at " + d.toFixed(2) + " from the centre, r " + b.r);
  if (SOLIDS.length) {
    const scanned = reg.near(p.x, p.z, PLAYER_RADIUS + 1).length;
    assert.ok(scanned <= 3, "colliders scanned near a butte: " + scanned);
    assert.ok(reg.size === allSolids().length);
  }
  let owned = 0;
  for (let ci = -9; ci <= 9; ci++) for (let cj = -9; cj <= 9; cj++) {
    owned += solidsForChunk(ci, cj, { x0: ORIGIN[0] + ci * 128, z0: ORIGIN[1] + cj * 128, x1: ORIGIN[0] + (ci + 1) * 128, z1: ORIGIN[1] + (cj + 1) * 128 }).length;
  }
  assert.equal(owned, allSolids().length, "each solid belongs to exactly one chunk in r 1150");
});
