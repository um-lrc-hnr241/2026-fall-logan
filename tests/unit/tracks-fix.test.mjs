import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeTerrain } from "../../js/world/terrain.js";
import { trackPath } from "../../js/world/biome-data.js";
import { createRoute } from "../../js/train/route.js";
import { railLines, buildRailGeometry } from "../../js/train/halts.js";
import { heightAt } from "../../js/world/height.js";

const data = JSON.parse(readFileSync(new URL("../../data/train.json", import.meta.url)));

function dSeg(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2));
  return Math.hypot(px - a[0] - t * dx, pz - a[1] - t * dz);
}
const dTrack = (x, z) => { let m = 1e9; for (let i = 0; i + 1 < trackPath.length; i++) m = Math.min(m, dSeg(x, z, trackPath[i], trackPath[i + 1])); return m; };

test("terrain: every rail ribbon / tie triangle faces up (normal y > 0)", () => {
  const T = makeTerrain("high");
  const g = T.mesh.geometry, P = g.getAttribute("position"), I = g.index, v0 = T.ribbonVertexStart;
  let n = 0;
  for (let i = 0; i < I.count; i += 3) {
    const [a, b, c] = [I.getX(i), I.getX(i + 1), I.getX(i + 2)];
    if (a < v0 || b < v0 || c < v0) continue;
    const V = [a, b, c].map((k) => [P.getX(k), P.getY(k), P.getZ(k)]);
    if (!V.every((p) => dTrack(p[0], p[2]) < 2.2)) continue; // rail pieces only (bed 3.2 wide, ties 2.5 long)
    const u = [V[1][0] - V[0][0], V[1][1] - V[0][1], V[1][2] - V[0][2]], w = [V[2][0] - V[0][0], V[2][1] - V[0][1], V[2][2] - V[0][2]];
    const ny = u[2] * w[0] - u[0] * w[2];
    n++;
    assert.ok(ny > 0, `triangle ${i / 3} faces down (ny ${ny})`);
  }
  assert.ok(n > 40, `found ${n} rail triangles`);
});

test("spur: drawn from the town prop end (63.5,-60) outward with no gap > 6 m", () => {
  const route = createRoute(data);
  const lines = railLines(route, trackPath);
  const geo = buildRailGeometry(lines, heightAt);
  const P = geo.getAttribute("position");
  // bed triangles: every 18th vertex group; collect all vertex xz
  const pts = [];
  for (let i = 0; i < P.count; i++) pts.push([P.getX(i), P.getZ(i)]);
  const near = pts.filter(([x, z]) => Math.hypot(x - 63.5, z + 60) < 8 && z < -55);
  const start = pts.reduce((m, [x, z]) => Math.min(m, Math.hypot(x - 63.5, z + 60)), 1e9);
  assert.ok(start <= 6, `nearest spur vertex to the town prop end is ${start.toFixed(1)} m away`);
  // coverage along the segment toward (0,-130): a drawn vertex within 3 m every 5 m, up to r 146 from origin
  const A = [63.5, -60], B = [0, -130], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  let covered = 0;
  for (let s = 6; s <= L - 6; s += 5) {
    const x = A[0] + (B[0] - A[0]) * s / L, z = A[1] + (B[1] - A[1]) * s / L;
    if (pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3.5)) covered++; else assert.fail(`no spur geometry near (${x.toFixed(1)}, ${z.toFixed(1)})`);
  }
  assert.ok(covered > 8);
  void near;
});
