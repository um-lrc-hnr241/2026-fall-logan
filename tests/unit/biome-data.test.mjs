import test from "node:test";
import assert from "node:assert/strict";
import * as D from "../../js/world/biome-data.js";

const O = D.ORIGIN;
const dO = (x, z) => Math.hypot(x - O[0], z - O[1]);

test("1: every landmark lies in its declared ring and the whole biome stays inside r 1250", () => {
  for (const l of [D.LANDMARKS.ranch.house, D.LANDMARKS.ranch.barn, D.LANDMARKS.ranch.windmill, D.LANDMARKS.ranch.corral, D.LANDMARKS.mazeHill, D.CROSSINGS.bridge, ...D.NEAR_MESAS]) {
    const d = dO(l.x, l.z);
    assert.ok(d >= D.RINGS.town && d <= D.RINGS.near, `${l.id} near ring: ${d.toFixed(0)}`);
  }
  for (const l of [D.LANDMARKS.camp, D.CROSSINGS.trestle, ...D.LANDMARKS.cabins, ...D.BUTTES] /* P3-16b: the rerouted line crosses the river out past r 400 */) {
    const d = dO(l.x, l.z);
    assert.ok(d >= D.RINGS.near && d <= D.RINGS.far, `${l.id} far ring: ${d.toFixed(0)}`);
  }
  for (const l of D.ALL_LANDMARKS) assert.ok(dO(l.x, l.z) + (l.r || 0) <= 1250, `${l.id} inside 1250`);
  for (const w of D.WALLS) for (const p of w.pts) assert.ok(dO(p[0], p[1]) <= 1250, `${w.id} ${p}`);
  for (const path of [D.riverPath, D.roadPath, D.trackPath]) for (const p of path) assert.ok(dO(p[0], p[1]) <= 1250);
  assert.ok(D.CAMERA_FAR >= 1400 && D.SKY_RADIUS_FAR < D.CAMERA_FAR);
});

test("2: illusion allow-list: no mesa hq / delos / lab / control / hq in any id, label or kind; kinds allowed", () => {
  const bad = /\bmesa hq\b|\bdelos\b|\blab\b|\bcontrol\b|\bhq\b/i;
  const items = [...D.ALL_LANDMARKS, ...D.WALLS, D.RIVER, D.ROAD, D.RANCH_ROAD, D.TRACK, D.LANDMARKS.ranch.herd];
  for (const it of items) {
    for (const f of [it.id, it.label, it.kind]) assert.ok(!bad.test(String(f)), `${it.id}: ${f}`);
    assert.ok(D.ALLOWED_KINDS.includes(it.kind), `${it.id} kind ${it.kind}`);
  }
  // word-anchored: innocent words pass, the real ones fail
  assert.ok(!bad.test("labyrinth") && !bad.test("elaborate") && bad.test("Delos tower") && bad.test("Mesa HQ") && bad.test("the lab"));
  // "Mesa" as a landscape word is fine, but no id may name the Mesa Hub itself
  assert.ok(!items.some((it) => /hub|hq|delos/i.test(`${it.id} ${it.label}`)));
});

test("3: track is one continuous line, straight at x 63.5 over z -60..130, radius >= 100 m, ends at portals", () => {
  const P = D.trackPath;
  for (let i = 1; i < P.length; i++) { const s = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); assert.ok(s > 0.5 && s <= 5.0001, `step ${i}: ${s}`); }
  const town = P.filter((p) => p[1] >= -60 && p[1] <= 130);
  assert.ok(town.length >= 38);
  for (const p of town) assert.ok(Math.abs(p[0] - 63.5) < 1e-9, `town section x ${p}`);
  let min = Infinity;
  for (let i = 1; i < P.length - 1; i++) min = Math.min(min, D.radiusAt(P[i - 1], P[i], P[i + 1]));
  assert.ok(min >= D.TRACK.minRadius, "min radius " + min);
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  assert.ok(d(P[0], D.TRACK.portals.n) <= 5 && d(P.at(-1), D.TRACK.portals.se) <= 5);
  // the portals sit on a canyon wall polyline
  for (const portal of Object.values(D.TRACK.portals)) {
    assert.ok(D.WALLS.some((w) => D.distToPolyline(w.pts, portal[0], portal[1]) <= 5), "portal on a wall " + portal);
  }
  for (const p of P) if (p[1] >= -50 && p[1] <= 96) assert.ok(p[0] >= 62, "clear of the walk bounds " + p);
});

test("4: river, road and track keep out of butte footprints; road and track cross the river only at the bridge / trestle", () => {
  const paths = { river: D.riverPath, road: D.roadPath, ranchRoad: D.ranchRoadPath, track: D.trackPath };
  for (const [name, path] of Object.entries(paths)) {
    for (const b of [...D.BUTTES, ...D.NEAR_MESAS]) {
      const clear = D.distToPolyline(path, b.x, b.z);
      assert.ok(clear > b.r, `${name} crosses ${b.id}: ${clear.toFixed(0)} <= ${b.r}`);
    }
  }
  const tx = D.polylineCross(D.trackPath, D.riverPath), rx = D.polylineCross(D.roadPath, D.riverPath);
  assert.ok(Math.hypot(tx[0] - D.CROSSINGS.trestle.x, tx[1] - D.CROSSINGS.trestle.z) < 30);
  assert.ok(Math.hypot(rx[0] - D.CROSSINGS.bridge.x, rx[1] - D.CROSSINGS.bridge.z) < 30);
  // each crosses exactly once: split at the crossing and check the rest does not cross again
  const afterT = D.trackPath.filter((p) => p[1] > tx[1] + 60), beforeT = D.trackPath.filter((p) => p[1] < tx[1] - 60);
  assert.equal(D.polylineCross(afterT, D.riverPath), null); assert.equal(D.polylineCross(beforeT, D.riverPath), null);
  const afterR = D.roadPath.filter((p) => p[1] > rx[1] + 40), beforeR = D.roadPath.filter((p) => p[1] < rx[1] - 40);
  assert.equal(D.polylineCross(afterR, D.riverPath), null); assert.equal(D.polylineCross(beforeR, D.riverPath), null);
  assert.equal(D.polylineCross(D.ranchRoadPath, D.riverPath), null);
  // the ranch, camp and Maze hill do not sit in the water
  const L = D.LANDMARKS;
  for (const o of [L.ranch.house, L.ranch.barn, L.ranch.windmill, L.ranch.corral, L.camp, L.mazeHill]) {
    assert.ok(D.distToPolyline(D.riverPath, o.x, o.z) > 12 + (o.r || 8), `${o.id} clear of the river`);
  }
  // road, track and river stay out of the walk bounds' footprint except the road's start at the gate
  assert.ok(D.roadPath[0][1] >= 96);
});
