import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { createBus } from "../../js/bus.js";
import { createMode } from "../../js/mode.js";
import { createCollision, PLAYER_RADIUS } from "../../js/controls/collide.js";
import { initControls } from "../../js/controls/controller.js";
import {
  createWalk, createFadeTeleport, AUTO_SPEED, rayFromPose, intersectGround, pickPoint, pickPlace, isClick, ARRIVE_DIST,
} from "../../js/controls/path.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const layout = createLayout(town);
const collision = createCollision(layout.colliders(), layout.bounds);
const near = (a, b, e = 0.5) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

function drive(w, pose, secs, dt = 1 / 60) {
  let r = "walking";
  for (let i = 0; i < Math.round(secs / dt) && r === "walking"; i++) r = w.step(pose, dt, collision);
  return r;
}

test("path: straight walk arrives within ARRIVE_DIST at 10 m/s cruise (eased) and turns to the target yaw", () => {
  const pose = { x: 0, z: 84, yaw: 0 };
  const w = createWalk({ x: 0, z: 74, yaw: Math.PI / 2 });
  let t = 0;
  let r = "walking";
  while (r === "walking" && t < 10) { r = w.step(pose, 1 / 60, collision); t += 1 / 60; }
  assert.equal(r, "arrived");
  assert.ok(Math.hypot(pose.x, pose.z - 74) <= ARRIVE_DIST + 1e-6);
  near(pose.yaw, Math.PI / 2, 1e-2);
  assert.ok(t > 1.2 && t < 2.0, "t=" + t); // old flat 5 m/s took 2.1 s+
});

test("path: speed profile starts slow, never exceeds AUTO_SPEED, eases out and does not overshoot", () => {
  assert.equal(AUTO_SPEED, 10);
  const pose = { x: 0, z: 90, yaw: 0 };
  const w = createWalk({ x: 0, z: 60 });
  const speeds = [], dists = [];
  let r = "walking";
  for (let i = 0; i < 600 && r === "walking"; i++) {
    const z0 = pose.z;
    r = w.step(pose, 1 / 60, collision);
    speeds.push(Math.abs(pose.z - z0) * 60); dists.push(Math.abs(pose.z - 60));
  }
  assert.equal(r, "arrived");
  assert.ok(speeds[0] < 4, "first frame " + speeds[0]);
  assert.ok(Math.max(...speeds) <= AUTO_SPEED + 1e-6, "peak " + Math.max(...speeds));
  assert.ok(Math.max(...speeds) > AUTO_SPEED - 0.5, "reaches cruise");
  const slow = speeds.filter((_, i) => dists[i] < 0.3);
  assert.ok(Math.max(...slow) < AUTO_SPEED * 0.6, "last 0.3 m slower than cruise: " + Math.max(...slow));
  assert.ok(pose.z >= 60 - 1e-6 && Math.abs(pose.z - 60) <= ARRIVE_DIST + 1e-6, "no overshoot z=" + pose.z);
});

test("path: no target yaw keeps the walking direction", () => {
  const pose = { x: 0, z: 84, yaw: 0 };
  assert.equal(drive(createWalk({ x: 0, z: 80 }), pose, 5), "arrived");
  near(pose.yaw, 0, 1e-3);
});

test("path: walking diagonally into a building face slides along it and never ends inside a collider", () => {
  // build-3 east face is x=-9.5 (z 49..61). Start east of it, target diagonal inside the wall.
  const pose = { x: -4, z: 58, yaw: 0 };
  const w = createWalk({ x: -9, z: 66 }); // goes past the corner, sliding along the face
  const frames = [];
  for (let i = 0; i < 400; i++) {
    const r = w.step(pose, 1 / 60, collision);
    frames.push({ ...pose });
    if (r !== "walking") break;
  }
  for (const f of frames) for (const c of layout.colliders()) assert.ok(layout.distanceToCollider(c, f.x, f.z) >= PLAYER_RADIUS - 0.02, `inside ${c.id}`);
  assert.ok(pose.z > 61, "slid along the wall, z=" + pose.z);
});

test("path: a target inside a building stops as stuck after about 1 s, at a free point", () => {
  const pose = { x: -4, z: 55, yaw: 0 };
  const w = createWalk({ x: -15, z: 55 }); // centre of build-3
  let t = 0, r = "walking";
  while (r === "walking" && t < 8) { r = w.step(pose, 1 / 60, collision); t += 1 / 60; }
  assert.equal(r, "stuck");
  assert.ok(t > 1 && t < 2.2, "stuck after " + t);
  assert.ok(pose.x > -9.5 + PLAYER_RADIUS - 0.05, "x=" + pose.x);
});

test("path: fade teleport jumps exactly once at black, then ends after 0.3 s", () => {
  const f = createFadeTeleport({ x: 5, z: 5 });
  let jumps = 0, maxA = 0, t = 0, r;
  do { r = f.step(1 / 60); t += 1 / 60; if (r.jump) jumps++; maxA = Math.max(maxA, r.alpha); } while (!r.done && t < 2);
  assert.equal(jumps, 1);
  near(maxA, 1, 0.05);
  near(t, 0.3, 0.03);
});

test("isClick: <= 4 px is a click, more is a drag", () => {
  assert.ok(isClick(0, 0)); assert.ok(isClick(3, 2.5)); assert.ok(isClick(4, 0));
  assert.ok(!isClick(3, 3)); assert.ok(!isClick(5, 0));
});

test("rayFromPose: screen centre looks along the pose heading; pitch down hits the ground ahead", () => {
  const r = rayFromPose({ x: 0, z: 0, yaw: 0, pitch: 0 }, 1.6, 70, 16 / 9, 0, 0);
  near(r.d.z, -1, 1e-9); near(r.d.x, 0, 1e-9);
  const l = rayFromPose({ x: 0, z: 0, yaw: Math.PI / 2, pitch: 0 }, 1.6, 70, 1, 0, 0); // yaw>0 turns left = -x
  near(l.d.x, -1, 1e-9);
  const down = rayFromPose({ x: 0, z: 0, yaw: 0, pitch: 0 }, 1.6, 70, 1, 0, -0.5);
  const g = intersectGround(down);
  assert.ok(g && g.z < 0 && g.z > -10, "ground hit z=" + (g && g.z));
  assert.equal(intersectGround(rayFromPose({ x: 0, z: 0, yaw: 0, pitch: 0 }, 1.6, 70, 1, 0, 0.5)), null, "sky");
  const right = rayFromPose({ x: 0, z: 0, yaw: 0, pitch: 0 }, 1.6, 70, 1, 0.5, 0);
  assert.ok(right.d.x > 0, "right of centre is +x");
});

test("pickPoint: building footprint beats the ground behind it; hosts and ground work; sky is null", () => {
  // standing at x=0,z=55 looking west (yaw pi/2) at build-3 (x -15)
  const ray = rayFromPose({ x: 0, z: 55, yaw: Math.PI / 2, pitch: 0 }, 1.6, 70, 16 / 9, 0, 0);
  assert.deepEqual(pickPoint(layout, ray), { type: "place", id: "build-3" });
  const host = rayFromPose({ x: 0, z: 53, yaw: -Math.PI / 2, pitch: 0 }, 1.6, 70, 16 / 9, 0, 0); // toward host-neve (3.5,53), h 1.8
  assert.deepEqual(pickPoint(layout, host), { type: "place", id: "host-neve" });
  const gnd = pickPoint(layout, rayFromPose({ x: 0, z: 84, yaw: 0, pitch: 0 }, 1.6, 70, 16 / 9, 0, -0.6));
  assert.equal(gnd.type, "ground");
  assert.ok(gnd.z < 84 && gnd.z > 60 && Math.abs(gnd.x) < 1e-6);
  assert.equal(pickPoint(layout, rayFromPose({ x: 0, z: 84, yaw: 0, pitch: 0 }, 1.6, 70, 16 / 9, 0, 0.8)), null);
  // ground hit far away is clamped to the bounds
  const far = pickPoint(layout, rayFromPose({ x: -50, z: 90, yaw: Math.PI / 2, pitch: 0 }, 1.6, 70, 16 / 9, 0, -0.01));
  assert.equal(far.type, "ground");
  assert.ok(far.x < layout.bounds.x[0] - 10, "P3-10b: radial limit, past the old town box " + far.x); // was the box wall
  assert.ok(Math.hypot(far.x - 0, far.z - 23) <= 905 - PLAYER_RADIUS + 1e-6);
  assert.equal(pickPlace(layout, rayFromPose({ x: 0, z: 84, yaw: Math.PI, pitch: 0 }, 1.6, 70, 1, 0, 0)), null);
});

// ---------- controller wiring ----------
function fakeCanvas() { const t = new EventTarget(); t.style = {}; t.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1600, height: 900 }); return t; }
function setup({ reduced = false } = {}) {
  const canvas = fakeCanvas();
  const app = { layout: createLayout(town), bus: createBus(), three: { canvas, camera: { fov: 70, aspect: 16 / 9, position: { y: 1.6 } } }, hud: null };
  app.mode = createMode(app);
  const opened = [];
  app.interact = { openPlace: (id) => { opened.push(id); } };
  const win = new EventTarget();
  win.matchMedia = () => ({ matches: reduced });
  const log = [];
  const marker = { show: (x, z) => log.push(["show", x, z]), arrive: () => log.push(["arrive"]), cancel: () => log.push(["cancel"]), shake: () => log.push(["shake"]), update() {} };
  const fades = [];
  const c = initControls(app, { win, doc: null, canvas, marker, fade: { set: (a) => fades.push(a) } });
  app.controls = c;
  app.mode.request("FLY_IN"); app.mode.request("WALK");
  return { app, c, canvas, win, opened, log, fades };
}
const run = (c, secs, dt = 1 / 60) => { for (let i = 0; i < Math.round(secs / dt); i++) c.update(dt); };
const ptr = (type, x, y, extra = {}) => ({ type, clientX: x, clientY: y, button: 0, pointerId: 1, ...extra });
function click(c, x, y) { c.pointer.pointerDown(ptr("pointerdown", x, y)); c.pointer.pointerUp(ptr("pointerup", x, y)); }

test("click on the ground ahead walks there and shows the marker; arrival fades it", () => {
  const { c, log } = setup();
  c.setPose({ x: 0, z: 84, yaw: 0, pitch: 0 });
  click(c, 800, 700); // below centre = ground ahead
  assert.ok(c.walking);
  const m = log.find((l) => l[0] === "show");
  assert.ok(m && m[2] < 84 && m[2] > 60, "marker z=" + (m && m[2]));
  run(c, 8);
  assert.ok(!c.walking);
  near(c.pose().z, m[2], 0.3); near(c.pose().x, m[1], 0.3);
  assert.ok(log.some((l) => l[0] === "arrive"));
});

test("click on a place walks to its approach, turns to its yaw, then opens it exactly once", () => {
  const { c, opened } = setup();
  c.setPose({ x: 0, z: 55, yaw: Math.PI / 2, pitch: 0 });
  click(c, 800, 450);
  assert.ok(c.walking);
  run(c, 0.3);
  assert.deepEqual(opened, []);
  run(c, 4);
  const a = layout.approach("build-3");
  near(c.pose().x, a.x, 0.2); near(c.pose().z, a.z, 0.2); near(c.pose().yaw, a.yaw, 0.02);
  assert.deepEqual(opened, ["build-3"]);
  run(c, 1);
  assert.deepEqual(opened, ["build-3"]);
});

test("a missing interact.openPlace is tolerated", () => {
  const { app, c } = setup();
  app.interact = null;
  c.setPose({ x: 0, z: 55, yaw: Math.PI / 2, pitch: 0 });
  click(c, 800, 450);
  run(c, 4);
  near(c.pose().x, layout.approach("build-3").x, 0.2);
});

test("a drag (> 4 px) looks around and does not walk; 4 px still counts as a click", () => {
  const { c } = setup();
  c.setPose({ x: 0, z: 84, yaw: 0, pitch: 0 });
  c.pointer.pointerDown(ptr("pointerdown", 800, 700));
  c.pointer.pointerMove(ptr("pointermove", 830, 700));
  c.pointer.pointerUp(ptr("pointerup", 830, 700));
  assert.ok(!c.walking);
  assert.notEqual(c.pose().yaw, 0);
  c.pointer.pointerDown(ptr("pointerdown", 800, 700));
  c.pointer.pointerMove(ptr("pointermove", 804, 700));
  c.pointer.pointerUp(ptr("pointerup", 804, 700));
  assert.ok(c.walking);
});

test("clicking the sky does nothing", () => {
  const { c } = setup();
  c.setPose({ x: 0, z: 84, yaw: 0, pitch: 0 });
  click(c, 800, 50);
  assert.ok(!c.walking);
});

test("cancel: key, wheel, drag-look, new click, setPose, mode change; each drops the pending open", () => {
  const cases = {
    key: ({ win }) => win.dispatchEvent(Object.assign(new Event("keydown"), { code: "KeyX" })),
    wheel: ({ c }) => c.pointer.wheel({ deltaY: 40, deltaX: 0, deltaMode: 0, ctrlKey: false, preventDefault() {} }),
    drag: ({ c }) => { c.pointer.pointerDown(ptr("pointerdown", 800, 450)); c.pointer.pointerMove(ptr("pointermove", 830, 450)); },
    setPose: ({ c }) => c.setPose({ x: 0, z: 70, yaw: 0 }),
    mode: ({ app }) => app.mode.request("READER", {}),
    cancelWalk: ({ c }) => c.cancelWalk(),
  };
  for (const [name, fn] of Object.entries(cases)) {
    const s = setup();
    s.c.setPose({ x: 0, z: 55, yaw: Math.PI / 2, pitch: 0 });
    click(s.c, 800, 450);
    run(s.c, 0.2);
    assert.ok(s.c.walking, name + ": walking");
    fn(s);
    assert.ok(!s.c.walking, name + ": cancelled");
    run(s.c, 4);
    assert.deepEqual(s.opened, [], name + ": open dropped");
  }
});

test("W mid-walk cancels (held key path) and keeps control", () => {
  const { c } = setup();
  c.setPose({ x: 0, z: 55, yaw: Math.PI / 2, pitch: 0 });
  click(c, 800, 450);
  run(c, 0.2);
  c.input.handleKeyDown({ code: "KeyW", target: null, preventDefault() {} });
  run(c, 0.1);
  assert.ok(!c.walking);
});

test("a new click replaces the walk: only the new place opens", () => {
  const { c, opened } = setup();
  c.setPose({ x: 0, z: 55, yaw: Math.PI / 2, pitch: 0 });
  click(c, 800, 450); // build-3
  run(c, 0.2);
  c.setPose({ x: 0, z: 55, yaw: Math.PI / 2, pitch: 0 });
  click(c, 800, 450);
  run(c, 0.2);
  c.pointer.pointerDown(ptr("pointerdown", 800, 700));
  c.pointer.pointerUp(ptr("pointerup", 800, 700)); // ground click replaces it
  run(c, 6);
  assert.deepEqual(opened, []);
});

test("stuck walk stops, shakes the marker and does not open", () => {
  const { c, opened, log } = setup();
  c.setPose({ x: -4, z: 55, yaw: 0, pitch: 0 });
  c.walkTo({ x: -15, z: 55 }, { onArrive: () => opened.push("x") });
  run(c, 4);
  assert.ok(!c.walking);
  assert.ok(log.some((l) => l[0] === "shake"));
  assert.deepEqual(opened, []);
});

test("clicks are ignored outside WALK", () => {
  const { app, c } = setup();
  app.mode.request("READER", {});
  c.pointer.pointerDown(ptr("pointerdown", 800, 700));
  c.pointer.pointerUp(ptr("pointerup", 800, 700));
  assert.ok(!c.walking);
});

test("reduced motion: a click fade-teleports (no walking frames in between), then opens", () => {
  const { c, opened, fades } = setup({ reduced: true });
  c.setPose({ x: 0, z: 55, yaw: Math.PI / 2, pitch: 0 });
  click(c, 800, 450);
  const a = layout.approach("build-3");
  const seen = [];
  for (let i = 0; i < 30; i++) { c.update(1 / 60); seen.push(c.pose()); }
  for (const p of seen) assert.ok((Math.abs(p.x) < 1e-9 && p.z === 55) || (Math.abs(p.x - a.x) < 1e-9 && Math.abs(p.z - a.z) < 1e-9), "only start or target poses");
  near(c.pose().x, a.x, 1e-9);
  near(c.pose().yaw, a.yaw, 1e-9);
  assert.deepEqual(opened, ["build-3"]);
  assert.ok(Math.max(...fades) >= 0.99 && fades.at(-1) === 0);
});

test("path: a click-walk to build-3's approach from 12 m south goes round the trough head-on in its line (fix-click-walk)", () => {
  const col = createCollision(layout.allColliders(), layout.bounds);
  const ap = layout.approach("build-3");
  const pose = { x: ap.x, z: ap.z + 12, yaw: 0 };
  const w = createWalk(ap);
  let r = "walking", y = 0;
  for (let i = 0; i < 600 && r === "walking"; i++) { y = col.groundAt(pose.x, pose.z, y); r = w.step(pose, 1 / 60, col, PLAYER_RADIUS, y); }
  assert.equal(r, "arrived");
  near(pose.x, ap.x, 0.2); near(pose.z, ap.z, 0.2);
});
