import test from "node:test";
import assert from "node:assert/strict";
import { TRAILS, trailWeightAt } from "../../js/world/trails.js";
import { riverPath, distToPolyline, FORD, CROSSINGS } from "../../js/world/biome-data.js";
import { riverWidthAt } from "../../js/world/height.js";

// Crossings a trail may legitimately use: the fords and the road bridge.
const CROSS = [...FORD.at, [CROSSINGS.bridge.x, CROSSINGS.bridge.z]];
const nearCrossing = (x, z) => CROSS.some((c) => Math.hypot(x - c[0], z - c[1]) <= FORD.halfLen + 4);
const onRiver = (x, z) => distToPolyline(riverPath, x, z) < riverWidthAt(x, z) / 2;

test("trail-river: crossing list is well formed", () => {
  for (const c of CROSS) assert.ok(Number.isFinite(c[0]) && Number.isFinite(c[1]), "crossing coords " + c);
});

test("trail-river: no trail centre point lies on the river surface except at a ford or the bridge", () => {
  const bad = [];
  for (const t of TRAILS) for (let i = 0; i < t.pts.length - 1; i++) {
    const a = t.pts[i], b = t.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
    for (let k = 0; k <= n; k++) {
      const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n;
      if (onRiver(x, z) && !nearCrossing(x, z)) bad.push(`${t.id} (${x.toFixed(0)}, ${z.toFixed(0)})`);
    }
  }
  assert.deepEqual(bad.slice(0, 10), [], `${bad.length} trail samples on the river`);
});

test("trail-river: trailWeightAt is zero on the river surface except at a crossing", () => {
  const bad = [];
  for (let i = 0; i < riverPath.length; i++) for (const off of [-1, 0, 1]) {
    const [rx, rz] = riverPath[i];
    const nx = riverPath[Math.min(i + 1, riverPath.length - 1)][0] - riverPath[Math.max(i - 1, 0)][0], nz = riverPath[Math.min(i + 1, riverPath.length - 1)][1] - riverPath[Math.max(i - 1, 0)][1];
    const l = Math.hypot(nx, nz) || 1, hw = riverWidthAt(rx, rz) / 2 * 0.9;
    const x = rx - nz / l * hw * off, z = rz + nx / l * hw * off;
    if (trailWeightAt(x, z) > 0 && !nearCrossing(x, z)) bad.push(`(${x.toFixed(0)}, ${z.toFixed(0)})`);
  }
  assert.deepEqual(bad.slice(0, 10), [], `${bad.length} river samples with trail weight`);
});
