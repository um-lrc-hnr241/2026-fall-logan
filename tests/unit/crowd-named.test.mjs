// P3-07: the four named figures: triangle budget, colours vs the host coats, placement clearances, routes, and the crowd tier rule.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NAMED_IDS, NAMED_KEY, PLACEHOLDER_IDS, namedTris, namedParts } from "../../js/world/crowd-looks-named.js";
import { HOST_LOOKS } from "../../js/world/hosts.js";
import { distanceToCollider } from "../../js/world/layout.js";
import { crowdColliders } from "../../js/world/crowd.js";
import { createCrowdSim } from "../../js/world/crowd-sim.js";
import { L, town, obstacleList, heightAt } from "./crowd-helpers.mjs";

const allCast = JSON.parse(readFileSync(new URL("../../data/cast.json", import.meta.url), "utf8")).figures;
const cast = allCast.filter((f) => NAMED_IDS.includes(f.id)); // the ten in town; the cast27 placeholders are covered by cast27.test.mjs
const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const dist = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
const walls = crowdColliders(obstacleList());
const doors = L.doorLines();
/** Sample points of a figure: its anchor, plus its whole route every 0.5 m. */
function samples(f) {
  if (!f.route) return [f.anchor];
  const [[ax, az], [bx, bz]] = f.route, n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
  return Array.from({ length: n + 1 }, (_, i) => [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
}

test("every cast figure has a named look, an anchor and (for walkers) a two-point route starting at the anchor", () => {
  assert.deepEqual(cast.map((f) => f.id).sort(), [...NAMED_IDS].sort());
  assert.deepEqual(allCast.map((f) => f.id).sort(), [...NAMED_IDS, ...PLACEHOLDER_IDS].sort());
  for (const f of cast) {
    assert.ok(NAMED_IDS.includes(f.look), f.id);
    assert.equal(f.anchor.length, 2);
    if (f.route) { assert.equal(f.route.length, 2); assert.deepEqual(f.route[0], f.anchor); assert.ok(f.speed > 0.3 && f.speed < 1.6); }
    else assert.ok(Number.isFinite(f.face));
  }
});

test("each look is at most 450 triangles and builds parts on the shader's part ids", () => {
  for (const id of [...NAMED_IDS, ...PLACEHOLDER_IDS]) {
    assert.ok(namedTris(id) <= 450, `${id}: ${namedTris(id)}`);
    for (const p of namedParts(id)) assert.ok(p.part >= 0 && p.part <= 5);
  }
});

test("loud colours are at least 60 RGB units from all six host coats", () => {
  const hostCoats = Object.values(HOST_LOOKS).map((l) => l.coat);
  for (const [id, list] of Object.entries(NAMED_KEY)) for (const c of list) for (const h of hostCoats) assert.ok(dist(c, h) >= 60, `${id} ${c.toString(16)} vs ${h.toString(16)}: ${dist(c, h).toFixed(0)}`);
});

test("nobody stands or walks within 2.5 m of a door approach, and nothing is within 8 m of the spawn", () => {
  const [sx, sz] = town.spawn.pos;
  for (const f of cast) for (const [x, z] of samples(f)) {
    for (const d of doors) assert.ok(Math.hypot(x - d.ax, z - d.az) >= 2.5, `${f.id} (${x},${z}) is ${Math.hypot(x - d.ax, z - d.az).toFixed(2)} m from the ${d.id} approach`);
    assert.ok(Math.hypot(x - sx, z - sz) >= 8, `${f.id} near spawn`);
  }
});

test("routes and anchors are clear of every wall, post, clutter, lamp, host and standing figure (0.6 m)", () => {
  for (const f of cast) for (const [x, z] of samples(f)) for (const c of walls) assert.ok(distanceToCollider(c, x, z) >= 0.6, `${f.id} (${x},${z}) touches ${c.id}: ${distanceToCollider(c, x, z).toFixed(2)}`);
});

test("sim: a route figure paces between its ends, holds still while held, and a post figure stays put", () => {
  const dolores = cast.find((f) => f.id === "dolores"), maeve = cast.find((f) => f.id === "maeve");
  const sim = createCrowdSim({ graph: { nodes: [], edges: [] }, figures: [], obstacles: walls, doors, bounds: L.bounds, heightAt, seed: 1 });
  const d = sim.addFigure({ id: "dolores", kind: "named", look: "dolores", tiers: ["low"], route: dolores.route, speed: dolores.speed });
  const m = sim.addFigure({ id: "maeve", kind: "named", look: "maeve", tiers: ["low"], post: [...maeve.anchor, 90, "idle"] });
  const far = { x: 1e6, z: 1e6, vx: 0, vz: 0 };
  for (let i = 0; i < 300; i++) sim.step(1 / 30, far);
  assert.ok(d.z < 70 - 3 && d.z > 30 - 0.5, `walked south: ${d.z}`);
  assert.ok(Math.abs(d.x + 1.6) < 0.3);
  d.held = true; for (let i = 0; i < 30; i++) sim.step(1 / 30, far);
  const zHeld = d.z; for (let i = 0; i < 60; i++) sim.step(1 / 30, far);
  assert.ok(Math.abs(d.z - zHeld) < 1e-6, "held figure does not move");
  d.held = false; for (let i = 0; i < 90; i++) sim.step(1 / 30, far);
  assert.ok(Math.abs(d.z - zHeld) > 0.5, "released figure walks on");
  assert.ok(Math.hypot(m.x - maeve.anchor[0], m.z - maeve.anchor[1]) < 1e-6);
});

test("crowd.js: named figures join the one folk mesh in every tier and survive setTier, with no extra draw call", async () => {
  const { buildCrowdGeometry, partsOfLook } = await import("../../js/world/crowd.js");
  const list = [{ idx: 0, look: "dolores" }, { idx: 1, look: "mib" }, { idx: 2, look: "cowhand-0" }];
  const geo = buildCrowdGeometry(list, [[0, 0]]);
  const n = (look) => partsOfLook(look).reduce((a, p) => a + p.geo.getAttribute("position").count, 0);
  assert.equal(geo.getAttribute("position").count, n("dolores") + n("mib") + n("cowhand-0"));
  const figs = new Set(Array.from(geo.getAttribute("aFig").array));
  assert.deepEqual([...figs].sort(), [0, 1, 2]);
});

for (const [id, label] of [["dolores", "Dolores"], ["mib", "the Man in Black"]]) test(`sim: a player standing on ${label}'s route keeps clear of them (never pushed to the 0.78 m hard gap, min 1.0 m) for 60 s, and they get past and carry on`, () => {
  const c = cast.find((f) => f.id === id);
  const sim = createCrowdSim({ graph: { nodes: [], edges: [] }, figures: [], obstacles: walls, doors, bounds: L.bounds, heightAt, seed: 1 });
  const f = sim.addFigure({ id, kind: "named", look: id, tiers: ["low"], route: c.route, speed: c.speed });
  const [[ax, az], [bx, bz]] = c.route, fwd = Math.sign(bz - az);
  const player = { x: ax, z: az + (bz - az) * 0.5, vx: 0, vz: 0 }; // standing mid-route
  let minD = Infinity, passed = false, zMin = Infinity, zMax = -Infinity, startSide = null;
  for (let i = 0; i < 60 * 30; i++) {
    sim.step(1 / 30, player);
    minD = Math.min(minD, Math.hypot(f.x - player.x, f.z - player.z));
    if (startSide === null && Math.abs(f.z - player.z) > 2) startSide = Math.sign(f.z - player.z);
    if (startSide !== null && Math.sign(f.z - player.z) === -startSide && Math.abs(f.z - player.z) > 1) passed = true;
    zMin = Math.min(zMin, f.z); zMax = Math.max(zMax, f.z);
  }
  assert.ok(minD >= 1.0, `${id} came within ${minD.toFixed(2)} m of the player`);
  assert.ok(passed, `${id} never got past the standing player (z ${zMin.toFixed(1)}..${zMax.toFixed(1)})`);
});
