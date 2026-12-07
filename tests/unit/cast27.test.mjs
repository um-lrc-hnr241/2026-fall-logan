// cast27: 27 talkable figures. 32-figure cap, season tag on nametags, people pins = the cast, the travel pose (3 m in front, walkable,
// facing), far open-world figures not stepped, open-world ground height, and nametag range for cast figures.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { L } from "./crowd-helpers.mjs";
import { createCrowd, MAX_NAMED } from "../../js/world/crowd.js";
import { CULL_R } from "../../js/world/crowd-sim.js";
import { heightAt, walkable } from "../../js/world/height.js";
import { distanceToCollider } from "../../js/world/layout.js";
import { peoplePins, personApproach, clusterIndex, PERSON_STAND } from "../../js/map/people.js";
import { initNametags, CAST_RANGE } from "../../js/ui/nametags.js";
import { makeDoc } from "./interact-fakedom.mjs";

const cast = JSON.parse(readFileSync(new URL("../../data/cast.json", import.meta.url), "utf8")).figures;
const mk = () => { const app = { mode: { current: "WALK" } }; const crowd = createCrowd(app, L, "high"); app.world = { crowd }; return { app, crowd }; };
const walls = L.crowdObstacles().filter((c) => c.top === undefined || c.top === Infinity);
const clear = (x, z) => Math.hypot(x, z) > 110 || walls.every((c) => distanceToCollider(c, x, z) >= 0.5);

test("data: 32 figures (27 + 5 scene figures), the ten first, S2 only on the six S2 characters, role text", () => {
  assert.equal(cast.length, 32);
  assert.deepEqual(cast.filter((c) => c.season === "S2").map((c) => c.id).sort(), ["akecheta", "emily", "jamesdelos", "juliet", "majorcraddock", "wyatt"]);
  for (const c of cast) assert.ok(!c.season || c.season === "S1" || c.season === "S2", c.id);
  for (const id of "angela rebus pickett ford bernard arnold elsie theresa hale stubbs felix sylvester akecheta emily juliet jamesdelos wyatt".split(" ")) assert.ok(cast.some((c) => c.id === id), id);
});

test("the crowd holds up to 32 named figures, no more", () => {
  assert.equal(MAX_NAMED, 32);
  const { crowd } = mk();
  const many = Array.from({ length: 40 }, (_, i) => ({ id: "x" + i, name: "X" + i, look: "dolores", anchor: [-250 + i, -150], face: 0 }));
  const ids = crowd.addNamed(many);
  assert.equal(ids.length, 32);
  assert.equal(crowd.namedFigures().length, 32);
});

test("all 32 are placed (no script needed), only scripted ones are talkable, season and role are kept", () => {
  const { crowd } = mk();
  const ids = crowd.addNamed(cast, { talk: (c) => ["dolores", "teddy"].includes(c.id) });
  assert.equal(ids.length, 32);
  assert.deepEqual(crowd.talkables().map((t) => t.id).sort(), ["dolores", "teddy"]);
  const w = crowd.namedFigures().find((f) => f.id === "wyatt");
  assert.equal(w.season, "S2"); assert.ok(w.role);
  assert.equal(crowd.namedFigures().find((f) => f.id === "ford").season, "S1");
});

test("figures out in the open world stand on the terrain, not at town y 0", () => {
  const { crowd } = mk();
  crowd.addNamed(cast);
  const ak = crowd.namedFigures().find((f) => f.id === "akecheta");
  assert.ok(Math.abs(ak.y - (heightAt(ak.x, ak.z) + 0.02)) < 1e-9 && ak.y > 5, `akecheta y ${ak.y}`);
  for (const f of crowd.namedFigures()) { assert.ok(Math.abs(f.x - cast.find((c) => c.id === f.id).anchor[0]) < 1e-9, f.id + " x clamped"); assert.ok(Number.isFinite(f.y)); }
});

test("far open-world figures are not stepped; near ones are; town figures always are", () => {
  const { crowd } = mk();
  crowd.addNamed([{ id: "walker", name: "W", look: "dolores", anchor: [-300, 0], route: [[-300, 0], [-300, 30]], speed: 1 }, { id: "town", name: "T", look: "teddy", anchor: [57.6, 66], route: [[57.6, 66], [57.6, 40]], speed: 1 }]);
  const w = crowd.namedFigures()[0], t = crowd.namedFigures()[1];
  const z0 = w.z, tz0 = t.z;
  for (let i = 0; i < 120; i++) crowd.update(1 / 30, { x: 0, z: 0 });
  assert.equal(w.far, true); assert.equal(w.z, z0, "far walker did not move");
  assert.ok(Math.abs(t.z - tz0) > 0.5, "town figure kept walking");
  for (let i = 0; i < 120; i++) crowd.update(1 / 30, { x: -300 + CULL_R - 20, z: 0 }); // 130 m away: stepped
  assert.equal(w.far, false); assert.ok(Math.abs(w.z - z0) > 0.5, "near walker moves");
});

test("people pins: one per figure, never gated, ids match the cast", () => {
  const { crowd } = mk();
  crowd.addNamed(cast);
  const pins = peoplePins(crowd.namedFigures(), { clear });
  assert.deepEqual(pins.map((p) => p.ref).sort(), cast.map((c) => c.id).sort());
  for (const p of pins) { assert.equal(p.kind, "person"); assert.equal(p.found, true); assert.ok(p.label); }
  assert.equal(pins.find((p) => p.ref === "juliet").season, "S2");
  const fan = clusterIndex(pins);
  assert.equal(fan.size, 32);
  const mesa = pins.filter((p) => Math.hypot(p.x + 231, p.z + 183) < 20);
  assert.equal(mesa.length, 11); assert.equal(new Set(mesa.map((p) => fan.get(p.id).k)).size, 11, "the Mesa pins fan out");
});

test("travel pose: 3 m in front of every figure, on walkable ground, clear of town walls, facing them", () => {
  const { crowd } = mk();
  crowd.addNamed(cast);
  for (const f of crowd.namedFigures()) {
    const a = personApproach(f, { clear });
    const d = Math.hypot(a.x - f.x, a.z - f.z);
    assert.ok(walkable(a.x, a.z), `${f.id} arrival not walkable`);
    assert.ok(clear(a.x, a.z), `${f.id} arrival in a wall`);
    assert.ok(Math.abs(d - PERSON_STAND) < 1e-6, `${f.id} arrival ${d.toFixed(2)} m`);
    const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), dot = (fx * (f.x - a.x) + fz * (f.z - a.z)) / d; // controls forward = (-sin yaw, -cos yaw)
    assert.ok(dot > 0.9999, `${f.id} not facing them: ${dot}`);
    const front = (a.x - f.x) * Math.sin(f.yaw) + (a.z - f.z) * Math.cos(f.yaw);
    assert.ok(front >= 0.5 * d - 1e-9, `${f.id}: arrival is not in front of the figure (${front.toFixed(2)})`);
  }
});

test("travel pose falls back to another side when the front is blocked", () => {
  const a = personApproach({ x: 0, z: 0, yaw: 0 }, { walkable: () => true, clear: (x, z) => z < 1 }); // the front (+z) is blocked
  assert.ok(Math.abs(Math.hypot(a.x, a.z) - 3) < 1e-6 && a.z < 1);
});

test("placeholder and town positions keep clear of town walls and doors", () => {
  for (const c of cast) {
    const [x, z] = c.anchor;
    if (Math.hypot(x, z) > 110) continue;
    for (const w of walls) assert.ok(distanceToCollider(w, x, z) >= 0.6, `${c.id} touches ${w.id}`);
    for (const d of L.doorLines()) assert.ok(Math.hypot(x - d.ax, z - d.az) >= 2.5, `${c.id} on the ${d.id} door line`);
  }
});

function harness(pose) {
  const { app, crowd } = mk();
  crowd.addNamed(cast);
  const doc = makeDoc(), orig = doc.createElement;
  doc.createElement = (t) => { const n = orig(t); n.style = {}; return n; };
  Object.assign(app, { layout: L, controls: { pose: () => pose, cameraY: () => 1.6 }, three: { camera: { fov: 70, aspect: 1.6 } }, ui: { mount: (n, el) => doc.body.appendChild(el) }, hooks: { register() {} }, bus: { on() {} }, interact: { state: () => ({ prompt: null }) } });
  return { nt: initNametags(app, { doc, win: { innerWidth: 1280, innerHeight: 800 }, quotes: {} }), doc, app };
}

test("nametags: cast figures get a card, S2 shows the small season tag, S1 does not", () => {
  const { nt, doc } = harness({ x: 0, z: 85.5, yaw: 0, pitch: 0 });
  nt.update(0.1, { mode: "WALK" });
  const labels = nt.state().labels.filter((l) => l.cast);
  assert.equal(labels.length, 32 + 14); // 32 cast + 14 show folk
  assert.equal(labels.find((l) => l.id === "wyatt").season, "S2");
  assert.equal(labels.find((l) => l.id === "ford").season, "S1");
  const tags = (id) => { const card = [...doc.getElementById("nametags").children].find((c) => c.dataset.id === id); return card ? card.children.filter((k) => k.className === "nt-season") : null; };
  assert.equal(tags("emily").length, 1); assert.equal(tags("emily")[0].textContent, "S2");
  assert.equal(tags("ford").length, 0);
});

test("nametags: a cast name shows only within range and in the line of sight", () => {
  const near = harness({ x: 57.4, z: 44 + 8, yaw: 0, pitch: 0 }); // Angela is 8 m ahead (looking down -z)
  near.nt.update(0.5, { mode: "WALK" }); near.nt.update(0.5, { mode: "WALK" });
  const l = (h, id) => h.nt.state().labels.find((x) => x.id === id);
  assert.ok(l(near, "angela").dist < CAST_RANGE);
  assert.equal(l(near, "angela").shown, true);
  const far = harness({ x: -250, z: -150 + 200, yaw: 0, pitch: 0 }); // Ford is 200 m ahead
  far.nt.update(0.5, { mode: "WALK" });
  assert.equal(l(far, "ford").shown, false);
  assert.equal(l(far, "ford").dist > CAST_RANGE, true);
});
