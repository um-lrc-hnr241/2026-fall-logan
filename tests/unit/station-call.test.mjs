// Sweetwater station building: the door zone, E, and the hop onto the platform (js/train/station.js).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { buildPlaces, buildStation, stationProvider } from "../../js/interact/places.js";
import { createThreshold, faceCoords } from "../../js/interact/threshold.js";
import { createPicker } from "../../js/interact/pick.js";
import { createTrainController, polyTrack, arcAtZ } from "../../js/train/controller.js";
import { createStationCall, onPlatformRect } from "../../js/train/station.js";
import { trackPath } from "../../js/world/biome-data.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const layout = createLayout(town);
const station = buildStation(layout);
const places = [...buildPlaces(layout), station];
const ACTIVE = { active: true, walking: false, walkId: null };
const platform = { x: [55.5, 59.6], z: [42, 78] };
function at(p, u, v) {
  const nx = Math.sin(p.rot), nz = Math.cos(p.rot);
  const fx = p.x + nx * p.d / 2, fz = p.z + nz * p.d / 2;
  return { x: fx + nx * v + nz * u, z: fz + nz * v - nx * u };
}

test("the station place sits where town.json puts it, facing the town", () => {
  assert.equal(station.kind, "station");
  assert.deepEqual([station.x, station.z], [52, 60]);
  assert.ok(Math.sin(station.rot) < -0.99); // front face looks west
});

test("station door zone fires on an inward crossing", () => {
  const th = createThreshold(places);
  const a = at(station, 0, 2.5); th.update(a, 0.1, ACTIVE); th.sync(a);
  let fired = null;
  for (let v = 2.5; v > -1.5 && !fired; v -= 0.07) { const r = th.update(at(station, 0, v), 0.1, ACTIVE); if (r.fire) fired = r.fire; }
  assert.equal(fired, "station");
});

test("station door zone does not fire on a teleport into the zone", () => {
  const th = createThreshold(places);
  th.update(at(station, 0, 20), 0.1, ACTIVE);
  const r = th.update(at(station, 0, 0.5), 0.1, ACTIVE);
  assert.equal(r.fire, null);
  for (let i = 0; i < 5; i++) assert.equal(th.update(at(station, 0, 0.5), 0.1, ACTIVE).fire, null);
});

test("station zone is also quiet when walking away outward", () => {
  const th = createThreshold(places);
  th.sync(at(station, 0, 0.2));
  let fired = null;
  for (let v = 0.2; v < 4; v += 0.07) { const r = th.update(at(station, 0, v), 0.1, ACTIVE); if (r.fire) fired = r.fire; }
  assert.equal(fired, null);
});

test("the prompt provider reads Call the train and activates the entry", () => {
  const calls = [];
  const pr = stationProvider(station, (via) => calls.push(via));
  const picker = createPicker([pr]);
  const front = at(station, 0, 2);
  const hit = picker.pick({ x: front.x, z: front.z, yaw: station.rot }, null);
  assert.equal(hit.kind, "station");
  assert.equal(picker.model(hit).action, "E · Call the train");
  pr.activate(hit.ref);
  assert.deepEqual(calls, ["key"]);
  assert.equal(picker.pick({ x: front.x - 30, z: front.z, yaw: 0 }, null), null);
});

function rig(start) {
  const track = polyTrack(trackPath, 5, 0.15), events = [];
  const ctl = createTrainController({ track, stopS: arcAtZ(track, 60), platform: { x: 57.5, z: 60 }, fogFar: () => 320, emit: (n) => events.push(n) });
  let p = { ...start };
  const sets = [];
  const sc = createStationCall({ ctl, platform, doorZ: 60, pose: () => p, setPose: (q) => { sets.push(q); p = { ...q }; } });
  return { ctl, events, sc, sets, get p() { return p; } };
}

test("E on the station: one train:call and the pose lands inside the platform rect, facing north", () => {
  const r = rig({ x: 46, z: 60, yaw: 0 });
  const out = r.sc.enter("key");
  assert.equal(out.called, true);
  assert.equal(r.events.filter((n) => n === "train:call").length, 1);
  assert.ok(onPlatformRect(r.p, platform), JSON.stringify(r.p));
  assert.equal(r.p.yaw, 0);
  assert.equal(r.ctl.state().state, "approach");
});

test("a second press while approaching or waiting does not call again", () => {
  const r = rig({ x: 46, z: 60, yaw: 0 });
  r.sc.enter("key");
  r.sets.length = 0;
  for (let t = 0; t < 2; t += 0.1) r.ctl.update(0.1, { pose: r.p, mode: "WALK" });
  r.sc.enter("door"); // still on the platform: no move either
  assert.equal(r.events.filter((n) => n === "train:call").length, 1);
  assert.equal(r.sets.length, 0);
  // from the street again while the train approaches: moves, never calls
  r.sc = createStationCall({ ctl: r.ctl, platform, doorZ: 60, pose: () => ({ x: 46, z: 60 }), setPose: (q) => r.sets.push(q) });
  const o = r.sc.enter("key");
  assert.equal(o.called, false); assert.equal(o.moved, true);
  assert.equal(r.events.filter((n) => n === "train:call").length, 1);
  // dwelling: E does not board either
  for (let t = 0; t < 40 && r.ctl.state().state !== "dwell"; t += 0.1) r.ctl.update(0.1, { pose: r.p, mode: "WALK" });
  assert.equal(r.ctl.state().state, "dwell");
  r.sc.enter("key");
  assert.equal(r.events.includes("train:board"), false);
});

test("the hop goes through fade(mid): the pose changes in the middle, once", () => {
  const track = polyTrack(trackPath, 5, 0.15), seen = [];
  const ctl = createTrainController({ track, stopS: arcAtZ(track, 60), platform: { x: 57.5, z: 60 }, fogFar: () => 320 });
  let mid = null;
  const sc = createStationCall({ ctl, platform, doorZ: 60, pose: () => ({ x: 46, z: 60 }), setPose: (q) => seen.push(q), fade: (m) => { mid = m; } });
  sc.enter("key");
  assert.equal(seen.length, 0); mid(); assert.equal(seen.length, 1);
});
