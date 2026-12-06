// Contract tests (master 3.2): every stub keeps the exact pinned init*(app) signature and handle shape,
// so work packages can fill modules without touching main.js. Run: npm test (needs register.mjs for "three").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as THREE from "three";
import { createBus } from "../../js/bus.js";
import { createStore } from "../../js/store.js";
import { createMode, MODES } from "../../js/mode.js";
import { createLayout } from "../../js/world/layout.js";
import { initApp, INIT_ORDER, defaultInits } from "../../js/app.js";
import { initWorld } from "../../js/world/town.js";
import { initControls } from "../../js/controls/index.js";
import { initInteract } from "../../js/interact/places.js";
import { initMap } from "../../js/map/diorama.js";
import { initSound } from "../../js/ui/sound.js";
import { initEntry } from "../../js/ui/entry.js";
import { initHud } from "../../js/ui/hud.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));

function makeApp() {
  const app = {
    three: { renderer: {}, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), canvas: {} },
    layout: createLayout(town),
    data: { town, quotes: {}, manifest: [] },
    bus: createBus(),
    store: createStore({ local: mem(), session: mem() }),
    world: null, controls: null, interact: null, map: null, sound: null, entry: null, hud: null, mode: null,
  };
  app.mode = createMode(app);
  return app;
}
function mem() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
const fns = (obj, names) => names.forEach((n) => assert.equal(typeof obj[n], "function", `${n} must be a function`));

test("every init function takes exactly (app)", () => {
  for (const f of [initWorld, initControls, initInteract, initMap, initSound, initEntry, initHud]) assert.equal(f.length, 1, f.name);
  assert.deepEqual(INIT_ORDER.map((x) => x[1]), ["initWorld", "initControls", "initInteract", "initMap", "initSound", "initEntry", "initHud"]);
  assert.deepEqual(Object.keys(defaultInits).sort(), INIT_ORDER.map((x) => x[1]).sort());
});

test("initApp calls each init exactly once, in order, storing the result on app", async () => {
  const app = makeApp();
  const calls = [];
  const inits = {};
  for (const [key, fn] of INIT_ORDER) inits[fn] = async (a) => { calls.push(fn); assert.equal(a, app); return { marker: key }; };
  await initApp(app, inits);
  assert.deepEqual(calls, INIT_ORDER.map((x) => x[1]));
  for (const [key] of INIT_ORDER) assert.deepEqual(app[key], { marker: key });
});

test("initWorld returns {targets,setVisited,update,pause,resume,setTier} and proxies carry placeId", async () => {
  const app = makeApp();
  const p = initWorld(app);
  assert.ok(p instanceof Promise, "initWorld is async");
  const w = await p;
  fns(w, ["setVisited", "update", "pause", "resume", "setTier"]);
  assert.ok(Array.isArray(w.targets));
  assert.deepEqual(w.targets.map((t) => t.userData.placeId).sort(), app.layout.ids().sort());
});

test("initControls: setPose / pose / walkTo / cancelWalk / pause / resume / update", () => {
  const app = makeApp();
  const c = initControls(app);
  fns(c, ["setPose", "pose", "walkTo", "cancelWalk", "pause", "resume", "update"]);
  assert.deepEqual({ ...c.pose() }, { ...app.layout.spawn() });
  c.setPose(app.layout.approach("build-1"));
  const pose = c.pose();
  assert.equal(pose.x, app.layout.approach("build-1").x);
  pose.x = 999; // read-only getter: mutation of the copy changes nothing
  assert.notEqual(c.pose().x, 999);
  const h = c.walkTo("build-3");
  fns(h, ["cancel"]);
});

test("initInteract / initMap / initSound / initEntry / initHud shapes", () => {
  const app = makeApp();
  const i = initInteract(app);
  fns(i, ["openPlace", "closeReader"]);
  assert.ok("prompt" in i);
  fns(initMap(app), ["open", "close", "update", "setVisited", "setPlayer", "pick", "dispose"]);
  const s = initSound(app);
  assert.equal(typeof s.status, "function");
  assert.equal(initEntry(app) !== null && typeof initEntry(app), "object");
  assert.equal(typeof initHud(app), "object");
});

test("every handle may carry onMode(next, prev)", async () => {
  const app = makeApp();
  await initApp(app);
  for (const [key] of INIT_ORDER) fns(app[key], ["onMode"]);
});

test("mode machine: legal moves, illegal moves return false, READER returns to returnMode", async () => {
  const app = makeApp();
  await initApp(app);
  const m = app.mode;
  assert.deepEqual([...MODES], ["LANDING", "FLY_IN", "WALK", "FLY_UP", "MAP", "READER", "TALK", "RIDE"]); // P3-02 added TALK and RIDE
  assert.equal(m.current, "LANDING");
  assert.equal(m.request("WALK"), false);
  assert.equal(m.request("READER"), false);
  assert.equal(m.request("nonsense"), false);
  const seen = [];
  app.bus.on("mode:exit", (e) => seen.push("exit:" + e.mode));
  app.bus.on("mode:enter", (e) => seen.push("enter:" + e.mode));
  assert.equal(m.request("FLY_IN"), true);
  assert.equal(m.request("WALK"), true);
  assert.equal(m.request("READER"), true);
  assert.equal(m.returnMode, "WALK");
  assert.equal(m.request("MAP"), false, "READER may only return to its returnMode");
  assert.equal(m.request("WALK"), true);
  assert.equal(m.request("FLY_UP"), true);
  assert.equal(m.request("MAP"), true);
  assert.equal(m.request("READER"), true);
  assert.equal(m.request("MAP"), true);
  assert.deepEqual(seen.slice(0, 4), ["exit:LANDING", "enter:FLY_IN", "exit:FLY_IN", "enter:WALK"]);
});

test("transition order: cancelWalk, mode:exit, onMode, mode:enter", async () => {
  const app = makeApp();
  await initApp(app);
  const log = [];
  app.controls.cancelWalk = () => log.push("cancelWalk");
  app.bus.on("mode:exit", () => log.push("exit"));
  app.hud.onMode = (n, p) => log.push(`hud:${p}>${n}`);
  app.bus.on("mode:enter", () => log.push("enter"));
  app.mode.request("FLY_IN");
  assert.deepEqual(log, ["cancelWalk", "exit", "hud:LANDING>FLY_IN", "enter"]);
});

test("main.js wires only through the pinned modules (no init call lives in main.js)", () => {
  const main = readFileSync(new URL("../../js/main.js", import.meta.url), "utf8");
  assert.match(main, /initApp\(app\)/);
  for (const n of ["initWorld", "initControls", "initInteract", "initMap", "initSound", "initEntry", "initHud"]) {
    assert.doesNotMatch(main, new RegExp(n), `${n} must not be referenced in main.js`);
  }
});

test("data.town matches app shape keys of master 3.2", () => {
  const app = makeApp();
  assert.deepEqual(Object.keys(app).sort(), ["bus", "controls", "data", "entry", "hud", "interact", "layout", "map", "mode", "sound", "store", "three", "world"]);
  assert.deepEqual(Object.keys(app.three).sort(), ["camera", "canvas", "renderer", "scene"]);
  assert.deepEqual(Object.keys(app.data).sort(), ["manifest", "quotes", "town"]);
});
