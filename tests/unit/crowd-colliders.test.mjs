// P3-02 / BUG-4: the townsfolk sim gets the obstacle list with only walls and small solids (top undefined or Infinity); standable
// colliders (decks, troughs and crates with a finite top) are not obstacles. Also holdUpdate (TALK turns held figures), the bounding
// sphere for figures outside the town, and folk as soft dynamic colliders for the player (addDynamic).
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { L } from "./crowd-helpers.mjs";
import { createCrowd, crowdColliders, boundsFor, TOWN_SPHERE } from "../../js/world/crowd.js";
import { createCollision } from "../../js/controls/collide.js";

test("crowdColliders keeps walls (no top, or top Infinity) and drops standable ones", () => {
  const list = [{ cx: 0, cz: 0, r: 1 }, { cx: 1, cz: 1, r: 1, top: Infinity }, { cx: 2, cz: 2, hw: 1, hd: 1, rot: 0, top: 0.8 }, { cx: 3, cz: 3, hw: 1, hd: 1, rot: 0, top: 0.19 }, { cx: 4, cz: 4, r: 1, top: 1.0 }];
  const out = crowdColliders(list);
  assert.deepEqual(out.map((c) => c.cx), [0, 1]);
  assert.equal(crowdColliders([]).length, 0);
});

test("today's obstacles (no top field) all reach the sim", () => {
  const crowd = createCrowd({ mode: { current: "WALK" } }, L, "high");
  assert.equal(crowd.wallCount, L.crowdObstacles().length);
});

test("standable colliders added to the layout are absent from the sim list", () => {
  const extra = [{ kind: "rect", cx: -7.8, cz: 20, hw: 0.5, hd: 1, rot: 0, top: 0.19 }, { kind: "circle", cx: 7.8, cz: 30, r: 0.8, top: 0.7 }, { kind: "circle", cx: 0, cz: 0, r: 1, top: Infinity }];
  const layout = { ...L, crowdObstacles: () => [...L.crowdObstacles(), ...extra] };
  const crowd = createCrowd({ mode: { current: "WALK" } }, layout, "high");
  assert.equal(crowd.wallCount, L.crowdObstacles().length + 1, "only the Infinity one joins");
});

test("the sim never treats a deck-like standable collider as an obstacle: walkers keep walking", () => {
  const deck = { kind: "rect", cx: -5.4, cz: 40, hw: 3, hd: 3, rot: 0, top: 0.19 };
  const layout = { ...L, crowdObstacles: () => [...L.crowdObstacles(), deck] };
  const crowd = createCrowd({ mode: { current: "WALK" } }, layout, "high");
  const x0 = crowd.sim.figures.map((f) => [f.x, f.z]);
  for (let i = 0; i < 300; i++) crowd.update(1 / 30, { x: 1e6, z: 1e6 });
  assert.ok(crowd.sim.figures.filter((f) => !f.post && Math.hypot(f.x - x0[f.idx][0], f.z - x0[f.idx][1]) > 3).length >= 10, "most walkers have gone somewhere");
});

test("boundsFor holds the whole town sphere and grows to hold a figure posted outside it", () => {
  const inside = boundsFor([[0, 23], [10, 60]]);
  assert.equal(inside.radius, TOWN_SPHERE.radius);
  const far = boundsFor([[0, 23], [200, 23]]);
  assert.ok(far.radius > TOWN_SPHERE.radius && far.containsPoint(new THREE.Vector3(200, 2, 23)));
});

test("update() does nothing outside WALK; holdUpdate() turns a held figure toward the player in any mode and ignores bad input", () => {
  const app = { mode: { current: "TALK" } };
  const crowd = createCrowd(app, L, "high");
  const a = crowd.sim.figures[0];
  a.yaw = 0;
  const player = { x: a.x + 5, z: a.z };
  for (let i = 0; i < 30; i++) crowd.holdUpdate(0.1, player, [a.id]);
  assert.ok(Math.abs(a.yaw - Math.PI / 2) < 0.05, "faces +x: " + a.yaw);
  const t = crowd.sim.time;
  crowd.update(0.1, { x: 0, z: 0 });
  assert.equal(crowd.sim.time, t, "update still does nothing outside WALK");
  crowd.holdUpdate(0, player, [a.id]); crowd.holdUpdate(0.1, null, [a.id]); crowd.holdUpdate(0.1, player, null); // no-ops, no throw
});

test("folk are soft dynamic colliders: one circle per visible figure of the tier, moving with it; the player cannot walk through them", () => {
  const col = createCollision(L.colliders(), L.bounds);
  const app = { mode: { current: "WALK" }, controls: { collision: col } };
  const crowd = createCrowd(app, L, "medium");
  crowd.update(1 / 30, { x: 1e6, z: 1e6 });
  assert.equal(col.dynamicCount, 12, "12 folk at Medium");
  const f = crowd.sim.figures.find((g) => g.kind === "folk" && g.tiers.includes("medium") && !g.post);
  assert.ok(col.blocked(f.x + 0.5, f.z, 0.4), "the player's circle cannot stand 0.5 m from a person (0.3 + 0.4 = 0.7)");
  crowd.setTier("low");
  crowd.update(1 / 30, { x: 1e6, z: 1e6 });
  assert.equal(col.dynamicCount, 6, "6 folk at Low");
  crowd.setEnabled(false);
  assert.equal(col.dynamicCount, 0, "none when the crowd is switched off");
});

test("a player walking straight at a standing figure is stopped at 0.7 m by the collider or the figure steps away first; never inside", () => {
  const col = createCollision(L.colliders(), L.bounds);
  const crowd = createCrowd({ mode: { current: "WALK" }, controls: { collision: col } }, L, "high");
  const post = crowd.sim.figures.find((f) => f.post && f.action === "lean");
  let P = { x: post.post.x + 4, z: post.post.z + 1.1 }, min = Infinity;
  for (let i = 0; i < 240; i++) { // 2.5 m/s toward the post, 8 s
    const dx = post.x - P.x, dz = post.z - P.z, d = Math.hypot(dx, dz) || 1;
    const q = col.move(P.x, P.z, (dx / d) * (2.5 / 30), (dz / d) * (2.5 / 30), 0.4);
    P = { x: q.x, z: q.z };
    crowd.update(1 / 30, P);
    for (const f of crowd.sim.figures) min = Math.min(min, Math.hypot(f.x - P.x, f.z - P.z));
  }
  assert.ok(min >= 0.7 - 0.02, "closest approach " + min.toFixed(2) + " m");
});
