// P3-02: world.register({update, setTier, setRig, meshes, runIn}) in js/world/town.js: who runs in which mode.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { createLayout } from "../../js/world/layout.js";
import { initWorld } from "../../js/world/town.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const L = createLayout(town);

function makeApp() {
  return {
    three: { renderer: { shadowMap: { enabled: false, autoUpdate: true, needsUpdate: false }, getDrawingBufferSize: (v) => v.set(1600, 900) }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), canvas: {} },
    layout: L, data: { town }, store: { visited: () => [] }, mode: { current: "WALK" },
  };
}
const spy = (extra = {}) => { const m = { updates: [], tiers: [], rigs: [], update(dt, ctx) { m.updates.push([dt, ctx.mode]); }, setTier(t) { m.tiers.push(t); }, setRig(r) { m.rigs.push(r); }, ...extra }; return m; };

let shared;
async function world() {
  if (!shared) { const app = makeApp(); shared = { app, world: await initWorld(app) }; }
  return shared;
}

test("default runIn is WALK only: runs in WALK; frozen in MAP, READER, TALK, RIDE, LANDING, FLY_UP", async () => {
  const { app, world: w } = await world();
  const m = spy();
  const off = w.register(m);
  for (const mode of ["LANDING", "FLY_IN", "WALK", "FLY_UP", "MAP", "READER", "TALK", "RIDE"]) { app.mode.current = mode; w.update(0.016); }
  assert.deepEqual(m.updates.map((u) => u[1]), ["WALK"]);
  assert.deepEqual(w.modules().at(-1).runIn, ["WALK"]);
  off();
});

test("in RIDE only modules that list RIDE update; TALK runs only a module that lists TALK", async () => {
  const { app, world: w } = await world();
  const walkOnly = spy(), rider = spy({ runIn: ["WALK", "RIDE"] }), talker = spy({ runIn: ["TALK"] });
  const offs = [walkOnly, rider, talker].map((m) => w.register(m));
  app.mode.current = "RIDE"; w.update(0.1); w.update(0.1);
  assert.equal(walkOnly.updates.length, 0);
  assert.equal(rider.updates.length, 2);
  assert.equal(talker.updates.length, 0);
  app.mode.current = "TALK"; w.update(0.1);
  assert.equal(rider.updates.length, 2, "the train does not run in TALK unless it asks");
  assert.equal(talker.updates.length, 1);
  app.mode.current = "WALK"; w.update(0.1);
  assert.equal(walkOnly.updates.length, 1); assert.equal(rider.updates.length, 3);
  offs.forEach((f) => f());
});

test("world.pause() (the reader) freezes every registered module in every mode; resume() restores", async () => {
  const { app, world: w } = await world();
  const m = spy({ runIn: ["WALK", "RIDE"] });
  const off = w.register(m);
  app.mode.current = "WALK";
  w.pause(); w.update(0.1);
  assert.equal(m.updates.length, 0);
  w.resume(); w.update(0.1);
  assert.equal(m.updates.length, 1);
  off();
});

test("update gets (dt, {mode, pose, camera}); a missing mode machine counts as WALK", async () => {
  const { app, world: w } = await world();
  let got = null;
  const off = w.register({ update: (dt, ctx) => { got = { dt, ...ctx }; } });
  app.mode.current = "WALK"; w.update(0.05);
  assert.equal(got.dt, 0.05); assert.equal(got.mode, "WALK"); assert.ok(got.camera);
  got = null;
  const keep = app.mode; app.mode = null; w.update(0.05); app.mode = keep;
  assert.ok(got && got.mode === "WALK");
  off();
});

test("a module joins at the current tier and rig; setTier and setRig fan out; unregister stops everything", async () => {
  const { world: w } = await world();
  w.setTier("medium"); w.setRig("day");
  const m = spy();
  const off = w.register(m);
  assert.deepEqual(m.tiers, ["medium"]); assert.deepEqual(m.rigs, ["day"]);
  w.setTier("low"); w.setRig("night");
  assert.deepEqual(m.tiers, ["medium", "low"]); assert.deepEqual(m.rigs, ["day", "night"]);
  assert.equal(off(), true);
  assert.equal(off(), false);
  w.setTier("high");
  assert.deepEqual(m.tiers, ["medium", "low"], "no calls after unregister");
});

test("meshes join the town root on register and leave on unregister", async () => {
  const { world: w } = await world();
  const mesh = new THREE.Object3D();
  const off = w.register({ meshes: [mesh] });
  assert.equal(mesh.parent, w.root);
  off();
  assert.equal(mesh.parent, null);
});

test("a module that throws is logged and does not stop the frame or the others", async () => {
  const { app, world: w } = await world();
  const bad = spy({ update() { throw new Error("boom"); }, setTier() { throw new Error("boom2"); } }), good = spy();
  const offs = [w.register({ ...bad, update() { throw new Error("boom"); } }), w.register(good)];
  const orig = console.error; const logged = []; console.error = (...a) => logged.push(a);
  try { app.mode.current = "WALK"; w.update(0.1); w.setTier("high"); } finally { console.error = orig; }
  assert.equal(good.updates.length, 1);
  assert.ok(logged.length >= 1);
  offs.forEach((f) => f());
});

test("register rejects a non-object", async () => {
  const { world: w } = await world();
  assert.throws(() => w.register(null), TypeError);
});
