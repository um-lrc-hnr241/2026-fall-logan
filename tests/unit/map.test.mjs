// WP11 + WP12b: the M map in node (no DOM): keys, Esc, flight timing, Walk there, camera lens, pure helpers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { initMap, DIORAMA_FAR } from "../../js/map/diorama.js";
import { FLY_UP_SECONDS, MAP_AT_SECONDS, REDUCED_FADE_SECONDS, easeInOut } from "../../js/map/flight.js";
import { plateFor, plateRim, fitDistance, FILL, DIORAMA_FOV, orbitPos } from "../../js/map/table.js";
import { orderPlaces, placeName, placeDetail, canRead, markerChar } from "../../js/map/strings.js";
import { markerKind } from "../../js/map/markers.js";
import { createMode, RIG_FADE_SECONDS } from "../../js/mode.js";
import { createInput } from "../../js/controls/input.js";
import { createLayout } from "../../js/world/layout.js";
import { comingTown } from "./coming-fixture.mjs";
import { createBus } from "../../js/bus.js";
import { CAMERA_FAR } from "../../js/world/biome-data.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const layout = createLayout(town);
const comingLayout = createLayout(comingTown(town)); // build 8 back in its unposted shape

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

test("DIORAMA_FAR is CAMERA_FAR from biome-data.js (2600 since P3-10b)", () => {
  assert.equal(DIORAMA_FAR, CAMERA_FAR);
  assert.equal(DIORAMA_FAR, 2600);
  assert.match(readFileSync(new URL("../../js/map/diorama.js", import.meta.url), "utf8"), /^export const DIORAMA_FAR = CAMERA_FAR;$/m);
});

test("M in WALK opens the map: FLY_UP, then MAP, camera move done within 0.9 s", () => {
  const app = makeApp();
  app.toWalk();
  app.key("KeyM");
  assert.equal(app.mode.current, "FLY_UP");
  const seen = app.step(FLY_UP_SECONDS);
  assert.equal(app.mode.current, "MAP", seen.join(","));
  assert.equal(app.map.state().flight, null, "flight finished by 0.9 s");
  assert.ok(app.events.some(([e]) => e === "map:open"));
  const h = app.map.state().here;
  assert.ok(Math.abs(h.x - 4) < 1e-6 && Math.abs(h.z - 60) < 1e-6 && Math.abs(h.yaw - 0.6) < 1e-6, JSON.stringify(h));
  assert.equal(app.world.rig, "day");
});

test("M in MAP closes it too; M does nothing on the landing or in FLY_UP", () => {
  const app = makeApp();
  app.key("KeyM");
  assert.equal(app.mode.current, "LANDING");
  app.toWalk();
  app.key("KeyM");
  app.key("KeyM"); // during FLY_UP: ignored
  assert.equal(app.mode.current, "FLY_UP");
  app.step(FLY_UP_SECONDS);
  assert.equal(app.mode.current, "MAP");
  app.key("KeyM");
  app.step(FLY_UP_SECONDS);
  assert.equal(app.mode.current, "WALK");
  assert.ok(app.events.some(([e]) => e === "map:close"));
});

test("Walk there flies down to layout.approach(id) and emits walk:start with the id", () => {
  const app = makeApp();
  app.toWalk();
  app.map.open();
  app.step(FLY_UP_SECONDS);
  assert.equal(app.map.pick("build-5"), true);
  assert.ok(app.events.some(([e, d]) => e === "place:select" && d.id === "build-5"));
  assert.equal(app.map.walkThere("build-5"), true);
  app.step(FLY_UP_SECONDS);
  assert.equal(app.mode.current, "WALK");
  const a = layout.approach("build-5");
  const p = app.controls.pose();
  assert.ok(Math.abs(p.x - a.x) < 1e-9 && Math.abs(p.z - a.z) < 1e-9 && Math.abs(p.yaw - a.yaw) < 1e-9);
  assert.ok(app.events.some(([e, d]) => e === "walk:start" && d.id === "build-5"));
});

test("reduced motion: no camera move, MAP and WALK one tick after the key", () => {
  const app = makeApp({ reduced: true });
  app.toWalk();
  app.key("KeyM");
  app.step(0.1);
  assert.equal(app.mode.current, "MAP");
  assert.equal(app.map.state().flight, null);
  app.key("Escape");
  app.step(0.1);
  assert.equal(app.mode.current, "WALK");
  assert.ok(REDUCED_FADE_SECONDS <= 0.2);
});

test("camera: diorama lens (fov 32, far DIORAMA_FAR) in MAP, main's lens back in WALK", () => {
  const app = makeApp();
  const cam = app.three.camera;
  app.map.applyCamera(cam);
  assert.equal(cam.far, DIORAMA_FAR, "landing uses the diorama far");
  assert.equal(cam.fov, DIORAMA_FOV);
  app.toWalk();
  app.map.applyCamera(cam);
  assert.equal(cam.far, 500);
  assert.equal(cam.fov, 70);
  app.map.open();
  app.step(0.3);
  app.map.applyCamera(cam);
  assert.equal(cam.far, DIORAMA_FAR);
  assert.ok(cam.fov < 70 && cam.fov > DIORAMA_FOV, `mid-flight fov ${cam.fov}`);
  assert.ok(cam.position.y > 1.65 && cam.position.y < 400, `rising, y=${cam.position.y}`);
});

test("flight timing constants follow the p2-01 rule", () => {
  assert.ok(FLY_UP_SECONDS <= 0.9);
  assert.ok(MAP_AT_SECONDS + RIG_FADE_SECONDS <= FLY_UP_SECONDS + 1e-9, "the rig fade ends with the move");
  assert.equal(easeInOut(0), 0);
  assert.equal(easeInOut(1), 1);
  assert.ok(Math.abs(easeInOut(0.5) - 0.5) < 1e-12);
  let prev = 0;
  for (let i = 1; i <= 100; i++) { const v = easeInOut(i / 100); assert.ok(v >= prev); prev = v; }
  assert.ok(easeInOut(0.1) < 0.1 && easeInOut(0.9) > 0.9, "slow in, slow out");
});

test("plate covers every footprint and the fitted camera keeps the rim inside the frame", () => {
  const plate = plateFor(layout);
  for (const p of layout.places()) assert.ok(Math.hypot(p.x - plate.cx, p.z - plate.cz) + Math.max(p.w, p.d) / 2 <= plate.r, p.id);
  for (const aspect of [1.6, 1.0, 0.6]) {
    const t = new THREE.Vector3(plate.cx, 0, plate.cz);
    const pts = plateRim(plate);
    const d = fitDistance(t, pts, aspect);
    const cam = new THREE.PerspectiveCamera(DIORAMA_FOV, aspect, 1, 1e5);
    const check = (dist) => {
      orbitPos(t, dist, 0, undefined, cam.position); cam.lookAt(t); cam.updateMatrixWorld(true);
      return pts.every((p) => { const v = p.clone().project(cam); return Math.abs(v.x) <= FILL.x + 1e-6 && Math.abs(v.y) <= FILL.y + 1e-6; });
    };
    assert.ok(check(d), `fits at ${d} (aspect ${aspect})`);
    assert.ok(!check(d * 0.9), `tight fit (aspect ${aspect})`);
  }
});

test("plate is finite with the station props, covers the depot and platform, and leaves the track out", () => {
  const plate = plateFor(layout);
  for (const k of ["cx", "cz", "r"]) assert.ok(Number.isFinite(plate[k]), `plate.${k} = ${plate[k]}`);
  const props = layout.props();
  const station = props.find((p) => p.type === "station");
  const track = props.find((p) => p.type === "track");
  assert.ok(station && track, "town has a station and a track");
  const inside = (x, z) => Math.hypot(x - plate.cx, z - plate.cz) <= plate.r;
  const half = Math.hypot(station.w, station.d) / 2;
  assert.ok(Math.hypot(station.x - plate.cx, station.z - plate.cz) + half <= plate.r, "depot on the plate");
  for (const x of station.platform.x) for (const z of station.platform.z) assert.ok(inside(x, z), `platform corner ${x},${z}`);
  assert.ok(!inside(...track.from) || !inside(...track.to), "the track runs off the plate (not fitted into it)");
  assert.ok(plate.r < 140, `plate not blown up by the track (r ${plate.r})`);
});

test("places panel order, names and card rules", () => {
  const ids = orderPlaces(layout.places()).map((p) => p.id);
  assert.deepEqual(ids.slice(0, 8), ["build-1", "build-2", "build-3", "build-4", "build-5", "build-6", "build-7", "build-8"]);
  assert.equal(ids.at(-1), "gate");
  assert.ok(ids.indexOf("dreams") < ids.indexOf("host-ian"));
  assert.equal(ids.length, layout.places().length);
  const b3 = layout.place("build-3");
  assert.equal(placeName(b3), "Build 3 · The Hotel");
  assert.equal(placeDetail(b3), "Individual");
  assert.equal(placeDetail(layout.place("build-2")), "Team");
  assert.equal(canRead(layout.place("build-8")), true, "build 8 is posted: Read it");
  assert.equal(canRead(comingLayout.place("build-8")), false, "coming places have no Read it");
  assert.equal(markerChar(layout.place("host-ian")), "I");
  assert.equal(markerChar(layout.place("dreams")), "D");
  assert.equal(markerKind(layout.place("build-3"), new Set(["build-3"])), "visited");
  assert.equal(markerKind(comingLayout.place("build-8"), new Set(["build-7"])), "coming");
  assert.equal(markerKind(layout.place("build-8"), new Set(["build-7"])), "open");
  assert.equal(markerKind(layout.place("build-1"), new Set()), "open");
});

test("table: shown on the day rig in overview, hides ground/road/plaza/mesas/sky, restores them; off when the biome exists", () => {
  const app = makeApp();
  const root = new THREE.Group();
  const mk = (n) => { const o = new THREE.Object3D(); o.name = n; root.add(o); return o; };
  const ground = mk("ground"), road = mk("road"), plaza = mk("plaza");
  app.world.root = root; app.world.mesas = new THREE.Object3D(); app.world.sky = new THREE.Object3D();
  const cam = app.three.camera;
  app.map.applyCamera(cam); // LANDING, day
  assert.equal(app.map.table.visible, true);
  assert.deepEqual([ground, road, plaza, app.world.mesas, app.world.sky].map((o) => o.visible), [false, false, false, false, false]);
  app.toWalk(); // night rig
  app.map.applyCamera(cam);
  assert.equal(app.map.table.visible, false);
  assert.deepEqual([ground, road, plaza, app.world.mesas, app.world.sky].map((o) => o.visible), [true, true, true, true, true]);
  app.world.biome = {};
  app.map.open(); app.step(0.9);
  app.map.applyCamera(cam);
  assert.equal(app.mode.current, "MAP");
  assert.equal(app.map.table.visible, false, "the biome's near ring is the table");
  assert.equal(ground.visible, true);
});

test("markers and the you-are-here marker are strictly hidden (visible === false) on the landing and in WALK", () => {
  const app = makeApp();
  const cam = app.three.camera;
  app.map.applyCamera(cam);
  assert.equal(app.map.markers.group.visible, false, "three.js only skips visible === false");
  assert.equal(app.map.here.group.visible, false);
  app.toWalk();
  app.map.applyCamera(cam);
  assert.equal(app.map.markers.group.visible, false);
  app.map.open(); app.step(0.9);
  app.map.applyCamera(cam);
  assert.equal(app.map.markers.group.visible, true);
  assert.equal(app.map.here.group.visible, true);
});
