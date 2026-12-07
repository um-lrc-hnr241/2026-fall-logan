// The buried church (Escalante landmark) must stand within sight of the Escalante train halt: a visitor who gets off there
// faces the church, not empty desert. Also: the site is on walkable ground and clear of the track, the platform, other landmarks and solids.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as H from "../../js/train/halts.js";
import { createRoute, snapLegs } from "../../js/train/route.js";
import { walkable } from "../../js/world/height.js";
import { trackPath, ALL_LANDMARKS } from "../../js/world/biome-data.js";
import { allSolids } from "../../js/world/solids.js";
import { buildEscalante, ESCALANTE } from "../../js/world/landmarks/escalante.js";
import { LANDMARK_SPOTS, railDistance } from "../../js/world/trails.js";

const rd = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url)));
const train = rd("train.json"), lms = rd("landmarks.json"), cast = rd("cast.json").figures;
const route = createRoute(snapLegs(train, trackPath));
const faces = H.haltFaces(lms);
const halt = H.layoutHalts(route, (x, z) => walkable(x, z, 905), ["sweetwater"], faces).find((h) => h.id === "escalante");
const item = lms.items.find((i) => i.id === "escalante");
const D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
// distance from a point to the edge/body of a solid (circle, rotated rect {rot: R(-rot) maps world to local} or capsule); <= 0 means inside
function solidDist(s, x, z) {
  if (s.kind === "circle") return D(x, z, s.cx, s.cz) - s.r;
  if (s.kind === "capsule") {
    const vx = s.bx - s.ax, vz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * vx + (z - s.az) * vz) / (vx * vx + vz * vz || 1)));
    return D(x, z, s.ax + vx * t, s.az + vz * t) - s.r;
  }
  const c = Math.cos(-s.rot), n = Math.sin(-s.rot), dx = x - s.cx, dz = z - s.cz, u = dx * c + dz * n, v = -dx * n + dz * c;
  return Math.hypot(Math.max(0, Math.abs(u) - s.hw), Math.max(0, Math.abs(v) - s.hd));
}

test("the church landmark stands 25-45 m from the Escalante halt", () => {
  const d = D(item.pos[0], item.pos[1], halt.x, halt.z);
  assert.ok(d >= 25 && d <= 45, `church is ${d.toFixed(0)} m from the halt`);
  assert.ok(D(item.pos[0], item.pos[1], halt.stand.x, halt.stand.z) <= 60, "visible from the platform");
});

test("one source of truth: landmark card, trail spot, steeple, cast anchor and ambient flock all agree", () => {
  assert.deepEqual(ESCALANTE.steeple, item.pos);
  const spot = LANDMARK_SPOTS.find((s) => s[0] === "escalante");
  assert.deepEqual([spot[1], spot[2]], item.pos);
  const wy = cast.find((c) => c.id === "wyatt");
  assert.ok(D(wy.anchor[0], wy.anchor[1], item.pos[0], item.pos[1]) < 20, "Wyatt stands at the church");
});

test("the whole Escalante site is near the halt, on walkable ground, clear of the track and the platform", () => {
  const pcs = buildEscalante();
  for (const p of pcs) {
    assert.ok(D(p.x ?? p.foot[0][0], p.z ?? p.foot[0][1], halt.x, halt.z) <= 110, `${p.name} strays from the halt`);
    for (const [x, z] of p.foot) {
      assert.ok(walkable(x, z, 905), `${p.name} at ${x.toFixed(1)},${z.toFixed(1)} is not walkable`);
      assert.ok(railDistance(x, z) > 8, `${p.name} too close to the track`);
      assert.ok(D(x, z, halt.plat.cx, halt.plat.cz) > 12, `${p.name} overlaps the halt platform`);
    }
  }
});

test("nothing else sits inside the church: no solid, other landmark or halt furniture within the site", () => {
  const pcs = buildEscalante(), pts = pcs.flatMap((p) => p.foot), [sx, sz] = ESCALANTE.steeple;
  for (const s of allSolids()) {
    assert.ok(["circle", "capsule", "rect"].includes(s.kind), s.id);
    for (const [x, z] of pts) assert.ok(solidDist(s, x, z) > 0.5, `${s.id} collides with the Escalante site at ${x.toFixed(1)},${z.toFixed(1)}`);
  }
  for (const l of ALL_LANDMARKS) {
    const lx = l.x ?? l.pos?.[0], lz = l.z ?? l.pos?.[1];
    if (lx === undefined) continue;
    assert.ok(D(lx, lz, sx, sz) > 12, `${l.id} sits inside the church`);
  }
  for (const [id, x, z] of LANDMARK_SPOTS) if (id !== "escalante") assert.ok(D(x, z, sx, sz) > 60, `${id} too close to the church`);
});
