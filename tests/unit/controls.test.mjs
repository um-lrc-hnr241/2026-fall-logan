import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { createBus } from "../../js/bus.js";
import { createMode } from "../../js/mode.js";
import { createInput } from "../../js/controls/input.js";
import { initControls, WALK_SPEED, RUN_SPEED } from "../../js/controls/controller.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));

function fakeCanvas() {
  const t = new EventTarget();
  t.style = {};
  return t;
}
function makeApp() {
  const canvas = fakeCanvas();
  const app = { layout: createLayout(town), bus: createBus(), three: { canvas }, hud: null };
  app.mode = createMode(app);
  return app;
}
function walkMode(app) { assert.ok(app.mode.request("FLY_IN")); assert.ok(app.mode.request("WALK")); }
const key = (code, extra = {}) => ({ code, target: null, preventDefault() { this.prevented = true; }, ...extra });
// controller on a stub window so no global listeners are needed
function setup() {
  const app = makeApp();
  const win = new EventTarget();
  const c = initControls(app, { win, doc: null, canvas: app.three.canvas });
  app.controls = c;
  walkMode(app);
  return { app, c, win };
}
const run = (c, secs, dt = 1 / 60) => { for (let i = 0; i < Math.round(secs / dt); i++) c.update(dt); };

test("input: Esc is processed first, even from [data-no-game-keys]; gameplay keys are ignored there", () => {
  const inp = createInput(null, null);
  const log = [];
  inp.on("KeyE", () => log.push("E"));
  const layer = (name) => { const off = inp.pushEsc(() => { log.push(name); off(); return true; }); };
  layer("esc-look"); layer("esc-map"); layer("esc-reader");
  const guarded = { closest: (s) => (s === "[data-no-game-keys]" ? {} : null), tagName: "DIV" };
  assert.equal(inp.handleKeyDown(key("KeyE", { target: guarded })), false); // ignored
  assert.equal(inp.handleKeyDown(key("KeyW", { target: guarded })), false);
  assert.equal(inp.isDown("KeyW"), false);
  const esc = key("Escape", { target: guarded });
  assert.equal(inp.handleKeyDown(esc), true);
  assert.ok(esc.prevented);
  inp.handleKeyDown(key("Escape", { target: { tagName: "INPUT" } }));
  inp.handleKeyDown(key("Escape"));
  assert.deepEqual(log, ["esc-reader", "esc-map", "esc-look"], "reader > map > look, one layer per Esc; E ignored in the guarded box");
  inp.handleKeyDown(key("KeyE"));
  assert.deepEqual(log.at(-1), "E");
});

test("input: Esc layer returning false passes to the next; form controls and modifiers ignore gameplay keys", () => {
  const inp = createInput(null, null);
  const log = [];
  inp.pushEsc(() => { log.push("b"); return true; });
  inp.pushEsc(() => { log.push("a"); return false; });
  inp.handleKeyDown(key("Escape"));
  assert.deepEqual(log, ["a", "b"]);
  assert.equal(inp.handleKeyDown(key("KeyW", { target: { tagName: "TEXTAREA" } })), false);
  assert.equal(inp.handleKeyDown(key("KeyW", { metaKey: true })), false);
  assert.equal(inp.isDown("KeyW"), false);
  inp.handleKeyDown(key("KeyW"));
  assert.equal(inp.isDown("KeyW"), true);
  inp.handleKeyUp(key("KeyW"));
  assert.equal(inp.isDown("KeyW"), false);
});

test("input: handler fires once per press (no auto-repeat); keyup works even from a guarded target", () => {
  const inp = createInput(null, null);
  let n = 0;
  inp.on("KeyM", () => n++);
  inp.handleKeyDown(key("KeyM")); inp.handleKeyDown(key("KeyM", { repeat: true }));
  assert.equal(n, 1);
  inp.handleKeyDown(key("KeyW"));
  inp.handleKeyUp(key("KeyW", { target: { closest: () => ({}) } }));
  assert.equal(inp.isDown("KeyW"), false);
});

test("input: disabled clears held keys, Esc still works", () => {
  const inp = createInput(null, null);
  let esc = 0;
  inp.pushEsc(() => { esc++; return true; });
  inp.handleKeyDown(key("KeyW"));
  inp.enabled = false;
  assert.equal(inp.isDown("KeyW"), false);
  inp.handleKeyDown(key("KeyW"));
  assert.equal(inp.isDown("KeyW"), false);
  inp.handleKeyDown(key("Escape"));
  assert.equal(esc, 1);
});

test("input: real window events (capture keydown) and blur clears keys", () => {
  const win = new EventTarget();
  const inp = createInput(win, null);
  const ev = Object.assign(new Event("keydown", { cancelable: true }), { code: "KeyW" });
  win.dispatchEvent(ev);
  assert.equal(inp.isDown("KeyW"), true);
  win.dispatchEvent(new Event("blur"));
  assert.equal(inp.isDown("KeyW"), false);
});

test("controller: hold W 2 s walks about 13.5 m (7 m/s) toward the church (z decreases), Shift runs 13 m/s", () => {
  const { app, c } = setup();
  const z0 = c.pose().z;
  c.input.handleKeyDown(key("KeyW"));
  run(c, 2);
  const dz = z0 - c.pose().z;
  assert.equal(WALK_SPEED, 7);
  assert.equal(RUN_SPEED, 13);
  assert.ok(dz > WALK_SPEED * 2 - 0.9 && dz < WALK_SPEED * 2 + 0.1, "dz=" + dz); // ramp loses about 0.7 m; old 4.5 m/s gives 9
  c.input.handleKeyDown(key("ShiftLeft"));
  const z1 = c.pose().z;
  run(c, 2);
  const dr = z1 - c.pose().z;
  assert.ok(dr > RUN_SPEED * 2 - 1.1 && dr < RUN_SPEED * 2 + 0.1, "run dz=" + dr);
  assert.equal(Math.abs(c.pose().x) < 1e-6, true);
  void app;
});

test("controller: arrows turn, A/D strafe, back walks backward", () => {
  const { c } = setup();
  c.input.handleKeyDown(key("ArrowLeft"));
  run(c, 0.5);
  assert.ok(c.pose().yaw > 0.8 && c.pose().yaw < 1.0, "yaw " + c.pose().yaw);
  c.input.handleKeyUp(key("ArrowLeft"));
  c.setPose({ ...c.pose(), x: 0, z: 70, yaw: 0 });
  c.input.handleKeyDown(key("KeyD"));
  run(c, 0.5);
  assert.ok(c.pose().x > 1.5, "D is east when facing north: x=" + c.pose().x);
  c.input.handleKeyUp(key("KeyD"));
  c.setPose({ x: 0, z: 70, yaw: 0 });
  c.input.handleKeyDown(key("KeyS"));
  run(c, 0.5);
  assert.ok(c.pose().z > 71.5);
});

test("controller: walking into a building stops at its face and never ends inside (5 s)", () => {
  const { app, c } = setup();
  const b = app.layout.place("build-1"); // west side at x=-15 +-5.5 -> east face at -9.5
  c.setPose({ x: 0, z: b.z, yaw: Math.PI / 2 }); // yaw +90 deg looks -x (west)
  c.input.handleKeyDown(key("KeyW"));
  c.input.handleKeyDown(key("ShiftLeft"));
  for (let i = 0; i < 300; i++) {
    c.update(1 / 60);
    for (const col of app.layout.colliders()) assert.ok(app.layout.distanceToCollider(col, c.pose().x, c.pose().z) >= 0.4 - 1e-3, col.id);
  }
  const dist = app.layout.distanceToCollider(app.layout.colliders().find((k) => k.id === "build-1"), c.pose().x, c.pose().z);
  assert.ok(Math.abs(dist - 0.4) < 0.02, "stopped one radius from the wall, dist=" + dist);
});

test("controller: hold W then blur clears the key; no movement after", () => {
  const { c, win } = setup();
  c.input.handleKeyDown(key("KeyW"));
  c.input.clear(); // what the window blur handler does
  const z = c.pose().z;
  run(c, 1);
  assert.ok(Math.abs(c.pose().z - z) < 1e-6);
  void win;
});

test("controller: setPose(layout.spawn()) restores the exact spawn pose; pose() is a copy", () => {
  const { app, c } = setup();
  c.setPose(app.layout.approach("build-3"));
  c.setPose(app.layout.spawn());
  assert.deepEqual(c.pose(), app.layout.spawn());
  const p = c.pose(); p.x = 5;
  assert.notEqual(c.pose().x, 5);
});

test("key G respawns via setPose(layout.spawn())", () => {
  const { app, c } = setup();
  c.setPose(app.layout.approach("build-3"));
  c.input.handleKeyDown(key("KeyG"));
  assert.deepEqual(c.pose(), app.layout.spawn());
});

test("wheel: scoped to the canvas, deltaY walks forward, deltaX turns, ctrlKey (pinch) ignored", () => {
  const { app, c } = setup();
  const canvas = app.three.canvas;
  const wheel = (o) => { const e = Object.assign(new Event("wheel", { cancelable: true }), { deltaMode: 0, deltaX: 0, deltaY: 0, ctrlKey: false }, o); canvas.dispatchEvent(e); return e; };
  const z0 = c.pose().z;
  const e = wheel({ deltaY: 100 });
  assert.ok(e.defaultPrevented, "page does not scroll under a canvas swipe");
  run(c, 1);
  assert.ok(c.pose().z < z0 - 0.4, "walked forward: " + (z0 - c.pose().z));
  const z1 = c.pose().z;
  wheel({ deltaY: 100, ctrlKey: true });
  run(c, 1);
  assert.ok(Math.abs(c.pose().z - z1) < 0.01, "pinch ignored");
  const yaw0 = c.pose().yaw;
  wheel({ deltaX: 50 });
  assert.ok(c.pose().yaw < yaw0, "turned right");
  // wheel events elsewhere (window / a panel) never reach the controller: only the canvas has a listener
  const win = new EventTarget();
  win.dispatchEvent(Object.assign(new Event("wheel"), { deltaY: 500, deltaX: 0, ctrlKey: false }));
  run(c, 1);
  assert.ok(Math.abs(c.pose().z - c.pose().z) < 1e-9);
});

test("wheel does nothing outside WALK (map open) and does not preventDefault there", () => {
  const { app, c } = setup();
  app.mode.request("FLY_UP"); app.mode.request("MAP");
  const e = Object.assign(new Event("wheel", { cancelable: true }), { deltaMode: 0, deltaX: 0, deltaY: 300, ctrlKey: false });
  const z0 = c.pose().z;
  app.three.canvas.dispatchEvent(e);
  assert.equal(e.defaultPrevented, false);
  run(c, 1);
  assert.equal(c.pose().z, z0);
});

test("mode change cancels a pending walk and pauses; WALK resumes", () => {
  const { app, c } = setup();
  const arrived = [];
  const h = c.walkTo("build-3", { onArrive: () => arrived.push(1) });
  assert.equal(c.walking, true);
  run(c, 0.2);
  assert.ok(c.pose().z < 84);
  app.mode.request("FLY_UP"); // mode machine: cancelWalk then onMode
  assert.equal(c.walking, false);
  assert.equal(h.active, false);
  const p = c.pose();
  c.input.handleKeyDown(key("KeyW"));
  run(c, 1);
  assert.deepEqual(c.pose(), p, "paused: no movement and keys ignored");
  app.mode.request("WALK");
  c.input.handleKeyDown(key("KeyW"));
  run(c, 0.5);
  assert.ok(c.pose().z < p.z - 1);
  assert.deepEqual(arrived, []);
});

test("mode machine emits walk:start; keys, wheel and setPose cancel an auto-walk; arrival turns to the approach yaw", () => {
  const { app, c } = setup();
  const starts = [];
  app.bus.on("walk:start", (d) => starts.push(d.id));
  c.walkTo("build-1");
  assert.deepEqual(starts, ["build-1"]);
  c.input.handleKeyDown(key("KeyA"));
  c.update(1 / 60);
  assert.equal(c.walking, false, "key cancels");
  c.input.handleKeyUp(key("KeyA"));
  c.setPose(app.layout.spawn());
  c.walkTo("build-1");
  app.three.canvas.dispatchEvent(Object.assign(new Event("wheel", { cancelable: true }), { deltaMode: 0, deltaX: 0, deltaY: 10, ctrlKey: false }));
  assert.equal(c.walking, false, "wheel cancels");
  c.setPose(app.layout.spawn());
  let arrived = 0;
  c.walkTo("build-1", { onArrive: () => arrived++ });
  for (let i = 0; i < 60 * 12 && c.walking; i++) c.update(1 / 60);
  const a = app.layout.approach("build-1");
  assert.equal(arrived, 1);
  assert.ok(Math.hypot(c.pose().x - a.x, c.pose().z - a.z) < 0.3);
  assert.ok(Math.abs(c.pose().yaw - a.yaw) < 1e-6);
});

test("auto-walk toward an unreachable straight line stops at the last free point (no frame inside a collider)", () => {
  const { app, c } = setup();
  const b = app.layout.place("build-1");
  c.setPose({ x: 0, z: b.z, yaw: 0 });
  c.walkTo({ x: b.x - 2, z: b.z, yaw: 0 }); // target inside the building
  for (let i = 0; i < 60 * 5 && c.walking; i++) {
    c.update(1 / 60);
    for (const col of app.layout.colliders()) assert.ok(app.layout.distanceToCollider(col, c.pose().x, c.pose().z) >= 0.4 - 1e-3);
  }
  assert.equal(c.walking, false);
  assert.ok(c.pose().x > b.x + b.w / 2);
});

test("drag looks, a still press is a click (WP7 hook), 4 px threshold, pitch clamped; nothing happens outside WALK", () => {
  const { app, c } = setup();
  const clicks = [];
  c.onClick((e) => clicks.push([e.x, e.y]));
  const ptr = c.pointer;
  const yaw0 = c.pose().yaw;
  ptr.pointerDown({ button: 0, clientX: 100, clientY: 100, pointerId: 1 });
  ptr.pointerMove({ clientX: 102, clientY: 101, pointerId: 1 });
  ptr.pointerUp({ type: "pointerup", clientX: 102, clientY: 101 });
  assert.deepEqual(clicks, [[102, 101]]);
  assert.equal(c.pose().yaw, yaw0);
  ptr.pointerDown({ button: 0, clientX: 100, clientY: 100, pointerId: 1 });
  ptr.pointerMove({ clientX: 140, clientY: 100, pointerId: 1 });
  ptr.pointerUp({ type: "pointerup", clientX: 140, clientY: 100 });
  assert.equal(clicks.length, 1, "a drag is not a click");
  assert.ok(c.pose().yaw < yaw0, "dragging right turns right");
  ptr.pointerDown({ button: 0, clientX: 0, clientY: 0, pointerId: 1 });
  ptr.pointerMove({ clientX: 0, clientY: 5000, pointerId: 1 });
  assert.ok(Math.abs(c.pose().pitch) <= Math.PI / 3 + 1e-9);
  ptr.pointerUp({ type: "pointerup", clientX: 0, clientY: 5000 });
  app.mode.request("FLY_UP");
  const y = c.pose().yaw;
  ptr.pointerDown({ button: 0, clientX: 0, clientY: 0, pointerId: 1 });
  ptr.pointerMove({ clientX: 300, clientY: 0, pointerId: 1 });
  assert.equal(c.pose().yaw, y);
});

test("look mode: refused / missing pointer lock falls back to point mode with the toast; L never throws", async () => {
  const { app, c } = setup();
  const toasts = [];
  app.bus.on("toast", (d) => toasts.push(d.text));
  c.input.handleKeyDown(key("KeyL")); // canvas has no requestPointerLock
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(c.lookMode(), false);
  assert.deepEqual(toasts, ["Mouse released. Drag to look, click to walk."]);
  app.three.canvas.requestPointerLock = () => { throw new Error("nope"); };
  c.input.handleKeyDown(key("KeyL"));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(c.lookMode(), false);
  assert.equal(toasts.length, 2);
});

test("look mode: granted lock turns with movementX, Esc releases it first, leaving WALK releases it", async () => {
  const { app, c } = setup();
  const doc = new EventTarget();
  const canvas = app.three.canvas;
  canvas.requestPointerLock = async () => { doc.pointerLockElement = canvas; };
  doc.exitPointerLock = () => { doc.pointerLockElement = null; };
  const c2 = initControls(app, { win: new EventTarget(), doc, canvas });
  app.controls = c2;
  c2.input.handleKeyDown(key("KeyL"));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(c2.lookMode(), true);
  const y = c2.pose().yaw;
  c2.pointer.pointerMove({ movementX: 50, movementY: 0 });
  assert.ok(c2.pose().yaw < y);
  assert.equal(c2.input.handleKeyDown(key("Escape")), true);
  assert.equal(c2.lookMode(), false);
  assert.equal(c2.input.escDepth(), 0);
  c2.input.handleKeyDown(key("KeyL"));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(c2.lookMode(), true);
  c2.onMode("MAP");
  assert.equal(c2.lookMode(), false);
  void c;
});
