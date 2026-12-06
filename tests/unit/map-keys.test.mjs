// WP11 + WP12b: Esc and M close the map (bug hunter: MAP ignored Esc). Imports only modules that exist on main
// 556a1fe, so on the WP1 stub this fails by assertion, not by a missing import.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { initMap } from "../../js/map/diorama.js";
const FLY_UP_SECONDS = 0.9; // p2-01 rule (the map's own constant lives in js/map/flight.js)
import { createMode } from "../../js/mode.js";
import { createInput } from "../../js/controls/input.js";
import { createLayout } from "../../js/world/layout.js";
import { createBus } from "../../js/bus.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const layout = createLayout(town);

function makeApp({ reduced = false } = {}) {
  const camera = new THREE.PerspectiveCamera(70, 1.6, 0.1, 500);
  const scene = new THREE.Scene();
  const app = { three: { scene, camera, renderer: null, canvas: null }, layout, bus: createBus(), events: [], rigs: [] };
  let pose = { x: 4, z: 60, yaw: 0.6, pitch: 0 };
  const input = createInput(null, null);
  app.controls = {
    input, eyeHeight: 1.65,
    pose: () => ({ ...pose }),
    setPose(p) { pose = { x: p.x, z: p.z, yaw: p.yaw ?? pose.yaw, pitch: p.pitch ?? 0 }; },
    cancelWalk() {}, onMode() {},
  };
  app.world = { rig: "day", targets: [], setRig(r) { this.rig = r; app.rigs.push(r); } };
  app.mode = createMode(app, { doc: null });
  for (const e of ["map:open", "map:close", "place:select", "walk:start"]) app.bus.on(e, (d) => app.events.push([e, d]));
  app.map = initMap(app, { doc: null, win: null, reducedMotion: () => reduced });
  app.mode.init();
  app.key = (code) => input.handleKeyDown({ code, target: null, preventDefault() {} });
  app.step = (s, dt = 0.1) => { const seen = []; for (let t = 0; t < s - 1e-9; t += dt) { app.mode.update(dt); seen.push(app.mode.current); } return seen; };
  app.toWalk = () => { app.mode.request("FLY_IN"); app.mode.request("WALK"); };
  return app;
}

test("Esc in MAP closes the map and returns to WALK at the same pose (fails on the WP1 stub)", () => {
  const app = makeApp();
  app.toWalk();
  app.mode.request("FLY_UP");
  app.step(FLY_UP_SECONDS);
  if (app.mode.current === "FLY_UP") app.mode.request("MAP");
  assert.equal(app.mode.current, "MAP");
  app.key("Escape");
  assert.equal(app.mode.current, "FLY_UP", "Esc starts the flight down");
  app.step(FLY_UP_SECONDS);
  assert.equal(app.mode.current, "WALK");
  assert.deepEqual(app.controls.pose(), { x: 4, z: 60, yaw: 0.6, pitch: 0 });
  assert.equal(app.world.rig, "night");
  assert.equal(app.controls.input.escDepth(), 0, "the map's Esc layer is gone in WALK");
});

test("Esc in MAP with the M key's layer: M opens, Esc closes, M opens, M closes", () => {
  const app = makeApp();
  app.toWalk();
  app.key("KeyM");
  app.step(FLY_UP_SECONDS);
  assert.equal(app.mode.current, "MAP", "M in WALK reaches MAP within 0.9 s");
  app.key("Escape");
  app.step(FLY_UP_SECONDS);
  assert.equal(app.mode.current, "WALK", "Esc closes");
  app.key("KeyM");
  app.step(FLY_UP_SECONDS);
  app.key("KeyM");
  app.step(FLY_UP_SECONDS);
  assert.equal(app.mode.current, "WALK", "M closes");
});
