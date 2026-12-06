import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { createBus } from "../../js/bus.js";
import { createMode } from "../../js/mode.js";
import { createCollision, STEP, PLAYER_RADIUS } from "../../js/controls/collide.js";
import { initControls } from "../../js/controls/controller.js";
import { createCameraRig } from "../../js/controls/index.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const layout = createLayout(town);
const R = PLAYER_RADIUS;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

test("seams: the old box and the new object ({town: box}) give identical blocked() and move() over 1,000 random moves", () => {
  const oldC = createCollision(layout.colliders(), layout.bounds);
  const newC = createCollision(layout.colliders(), { town: layout.bounds, groundHeight: () => 0 });
  const rnd = rng(7);
  const [x0, x1] = layout.bounds.x, [z0, z1] = layout.bounds.z;
  let hits = 0, moved = 0;
  for (let i = 0; i < 1000; i++) {
    const x = x0 - 3 + rnd() * (x1 - x0 + 6), z = z0 - 3 + rnd() * (z1 - z0 + 6);
    const dx = (rnd() - 0.5) * 6, dz = (rnd() - 0.5) * 6;
    assert.equal(newC.blocked(x, z, R), oldC.blocked(x, z, R));
    assert.deepEqual(newC.move(x, z, dx, dz, R), oldC.move(x, z, dx, dz, R));
    assert.deepEqual(newC.resolve(x, z, R), oldC.resolve(x, z, R));
    if (oldC.blocked(x, z, R)) hits++; else moved++;
  }
  assert.ok(hits > 50 && moved > 50, `both blocked (${hits}) and free (${moved}) samples were covered`);
  assert.equal(newC.count, oldC.count);
});

test("seams: y defaults to 0, walls stay walls at every height, and groundHeight is the old-form option", () => {
  const plain = createCollision(layout.colliders(), layout.bounds);
  const withY = createCollision(layout.colliders(), layout.bounds, { groundHeight: () => 0 });
  const b1 = layout.place("build-1");
  assert.equal(plain.blocked(b1.x, b1.z, R), true);
  assert.equal(plain.blocked(b1.x, b1.z, R, 0), plain.blocked(b1.x, b1.z, R));
  assert.equal(plain.blocked(b1.x, b1.z, R, 2.0), true, "a jump can never clear a building");
  assert.equal(plain.blocked(b1.x, b1.z, R, 50), true);
  assert.equal(withY.groundAt(0, 70, 0), 0);
  assert.equal(STEP, 0.35);
});

test("seams: the world object: limit is a radius from ORIGIN, terrain.walkable blocks, groundHeight feeds groundAt", () => {
  const c = createCollision([], { town: layout.bounds, limit: 100, groundHeight: (x) => (x > 50 ? 3 : 0), terrain: { walkable: (x) => x < 80 } });
  assert.equal(c.blocked(0, 23, R), false);
  assert.equal(c.blocked(99, 23, R), true, "inside r 100 but past the wall by the radius r");
  assert.equal(c.blocked(60, 23, R), false);
  assert.equal(c.blocked(85, 23, R), true, "unwalkable terrain");
  assert.equal(c.blocked(0, 130, R), true, "outside the radius");
  assert.equal(c.groundAt(60, 23, 0), 3);
  const p = c.resolve(0, 200, R);
  assert.ok(Math.hypot(p.x, p.z - 23) <= 100 - R + 1e-6);
});

test("seams: top and standable: a 0.8 m prop blocks at y 0, is climbed from 0.45, stood on, and walked off", () => {
  const prop = { id: "crate", kind: "rect", cx: 0, cz: 0, rot: 0, hw: 1, hd: 1, top: 0.8, standable: true };
  const c = createCollision([prop], { x: [-20, 20], z: [-20, 20] });
  assert.equal(c.blocked(0, 0, R, 0), true);
  assert.equal(c.blocked(0, 0, R, 0.44), true);
  assert.equal(c.blocked(0, 0, R, 0.45), false, "top <= y + STEP: walk onto it");
  assert.equal(c.groundAt(0, 0, 0), 0, "not reachable from the ground by walking");
  assert.equal(c.groundAt(0, 0, 0.5), 0.8);
  assert.equal(c.groundAt(0, 0, 1.2), 0.8);
  assert.equal(c.groundAt(1.15, 0, 1.2), 0, "past the 0.1 m ledge margin you fall");
  assert.equal(c.landingOn(0, 0, 1.0, 0.7), 0.8, "falling through the top lands on it");
  assert.equal(c.landingOn(0, 0, 1.0, 0.9), null, "still above");
  assert.equal(c.landingOn(3, 0, 1.0, -0.2), 0, "ground");
  const wall = { id: "w", kind: "rect", cx: 5, cz: 0, rot: 0, hw: 1, hd: 1 };
  const c2 = createCollision([wall], { x: [-20, 20], z: [-20, 20] });
  assert.equal(c2.groundAt(5, 0, 5), 0, "walls are never standable");
  assert.equal(c2.blocked(5, 0, R, 9), true);
});

test("seams: dynamic colliders push the player out and never trap, over 300 random arrivals", () => {
  const c = createCollision(layout.colliders(), layout.bounds);
  const base = c.count;
  const rnd = rng(11);
  let pushed = 0;
  for (let i = 0; i < 300; i++) {
    const x = -8 + rnd() * 16, z = 55 + rnd() * 25; // the open street
    if (c.blocked(x, z, R)) continue;
    const id = "train-" + (i % 3);
    c.addDynamic(id, { kind: "rect", cx: x + (rnd() - 0.5), cz: z + (rnd() - 0.5), rot: rnd() * 3, hw: 1.4, hd: 4 });
    assert.equal(c.blocked(x, z, R), true, "the car is on the player");
    const p = c.escape(x, z, R);
    assert.equal(c.blocked(p.x, p.z, R), false, "pushed to a free point");
    assert.ok(Math.hypot(p.x - x, p.z - z) < 9);
    pushed++;
    // moving: update() shifts the shape; the next resolve still frees the player
    c.update(id, { kind: "rect", cx: p.x, cz: p.z, rot: 0.5, hw: 1.4, hd: 4 });
    const q = c.escape(p.x, p.z, R);
    assert.equal(c.blocked(q.x, q.z, R), false);
    c.remove(id);
  }
  assert.ok(pushed > 200);
  assert.equal(c.count, base, "all removed");
  assert.equal(c.remove("nope"), false);
  assert.equal(c.update("nope", { kind: "circle", cx: 0, cz: 0, r: 1 }), false);
});

test("seams: a controller player standing where a dynamic car arrives is nudged out within a frame", () => {
  const { c } = ctl();
  c.setPose({ x: 0, z: 70, yaw: 0 });
  c.collision.addDynamic("car", { kind: "rect", cx: 0, cz: 70, rot: 0, hw: 1.4, hd: 4 });
  c.update(1 / 60);
  assert.equal(c.collision.blocked(c.pose().x, c.pose().z, R, 0), false);
  assert.ok(Math.abs(c.pose().x) > 1.5 || Math.abs(c.pose().z - 70) > 4, "left the car's footprint");
});

function ctl(env = {}) {
  const canvas = Object.assign(new EventTarget(), { style: {} });
  const app = { layout, bus: createBus(), three: { canvas }, hud: null };
  app.mode = createMode(app);
  const c = initControls(app, { win: new EventTarget(), doc: null, canvas, ...env });
  app.controls = c;
  app.cameraRig = createCameraRig(app);
  assert.ok(app.mode.request("FLY_IN")); assert.ok(app.mode.request("WALK"));
  return { app, c };
}
const click = (c, x, y) => { c.pointer.pointerDown({ clientX: x, clientY: y, button: 0, pointerId: 1 }); c.pointer.pointerUp({ clientX: x, clientY: y, pointerId: 1 }); };

test("seams: setClickResolver consumes a click and no competing walk starts; false falls through to click-walk", () => {
  const { c } = ctl();
  c.setPose({ x: 0, z: 80, yaw: 0, pitch: 0 });
  const seen = [];
  c.setClickResolver((hit, ev) => { seen.push(hit && hit.type); return true; });
  click(c, 640, 560); // below the horizon: the ground
  assert.deepEqual(seen, ["ground"]);
  assert.equal(c.walking, false, "consumed: no walk");
  // an existing walk is replaced (stopped) by a consumed click too
  c.setClickResolver(null);
  click(c, 640, 560);
  assert.equal(c.walking, true, "no resolver: normal click-walk");
  c.setClickResolver(() => true);
  click(c, 640, 560);
  assert.equal(c.walking, false, "a consumed click stops the controller's own walk");
  c.setClickResolver(() => false);
  click(c, 640, 560);
  assert.equal(c.walking, true, "false: not consumed");
  c.setClickResolver(() => { throw new Error("boom"); });
  const oe = console.error; console.error = () => {};
  click(c, 640, 560);
  console.error = oe;
  assert.equal(c.walking, true, "a throwing resolver never kills clicks");
});

test("seams: camera override supplies the camera and is cleared on every exit path", () => {
  const { app } = ctl();
  const rig = app.cameraRig;
  const pose = { x: 1, y: 2, z: 3, yaw: 0.5, pitch: 0.1 };
  assert.equal(rig.frame(), null, "no override: nothing");
  rig.setOverride(() => pose);
  assert.deepEqual(rig.frame(), pose);
  assert.equal(rig.active, true);
  rig.setOverride(null);
  assert.equal(rig.frame(), null); assert.equal(rig.active, false);
  // 1. fn returns null: done
  rig.setOverride(() => null); assert.equal(rig.frame(), null); assert.equal(rig.active, false);
  // 2. fn throws
  const oe = console.error; console.error = () => {};
  rig.setOverride(() => { throw new Error("x"); }); assert.equal(rig.frame(), null); assert.equal(rig.active, false);
  console.error = oe;
  // 3. a forced mode change (M from WALK) clears it, via mode:exit and via the frame check
  rig.setOverride(() => pose);
  assert.ok(app.mode.request("FLY_UP"));
  assert.equal(rig.active, false, "mode:exit cleared it");
  assert.equal(rig.frame(), null);
  assert.ok(app.mode.request("WALK"));
  // 4. installed in WALK, then a mode change nobody announced (current differs): frame() clears
  rig.setOverride(() => pose);
  app.mode.request("READER"); // illegal from FLY_UP? we are in WALK again, so legal
  assert.equal(rig.active, false);
  assert.equal(rig.frame(), null);
  // 5. installed after entering a mode, survives until that mode is left
  app.mode.request("WALK");
  rig.setOverride(() => pose);
  assert.deepEqual(rig.frame(), pose); assert.deepEqual(rig.frame(), pose);
  rig.clear(); assert.equal(rig.frame(), null);
});
