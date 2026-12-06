// show-people: five scene figures (data/cast.json) and fourteen named Sweetwater townsfolk (town.json folk + FOLK_SHOW_LOOK).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { L } from "./crowd-helpers.mjs";
import { createCrowd } from "../../js/world/crowd.js";
import { FOLK_SHOW_LOOK } from "../../js/world/crowd-looks-folk.js";
import { isNamedLook, namedTris, SHOW_IDS } from "../../js/world/crowd-looks-named.js";
import { walkable } from "../../js/world/height.js";
import { peoplePins } from "../../js/map/people.js";
import { initNametags } from "../../js/ui/nametags.js";
import { makeDoc } from "./interact-fakedom.mjs";

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const cast = json("../../data/cast.json").figures, town = json("../../data/town.json");
const SCENE = { peterabernathy: [[-40, -40], "S1E1"], lawrencesdaughter: [[330, -297], "S1E4"], majorcraddock: [[610, -484], "S2E2"], ellazo: [[413, 305], "S1E5"], slimmiller: [[430, 254], "S1E5"] };
const mk = () => { const app = { mode: { current: "WALK" } }; const crowd = createCrowd(app, L, "high"); app.world = { crowd }; return { app, crowd }; };

test("scene figures: 3 to 5 m from their landmark, on walkable ground, standing, with an episode tag and a known look", () => {
  for (const [id, [lm, ep]] of Object.entries(SCENE)) {
    const c = cast.find((f) => f.id === id);
    assert.ok(c, id);
    const d = Math.hypot(c.anchor[0] - lm[0], c.anchor[1] - lm[1]);
    assert.ok(d >= 3 && d <= 5, `${id} ${d.toFixed(2)} m from its landmark`);
    for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) assert.ok(walkable(c.anchor[0] + i, c.anchor[1] + j), `${id} ground`);
    assert.equal(c.ep, ep); assert.ok(c.face !== undefined && !c.route, `${id} stands`);
    assert.ok(isNamedLook(c.look) && namedTris(c.look) <= 450, c.look);
  }
  assert.equal(cast.find((f) => f.id === "majorcraddock").season, "S2");
});

test("scene figures: placed, not talkable, one people pin each, nametag reads Name + episode", () => {
  const { app, crowd } = mk();
  crowd.addNamed(cast, { talk: (c) => ["dolores", "teddy"].includes(c.id) });
  const ids = Object.keys(SCENE);
  assert.ok(crowd.talkables().every((t) => !ids.includes(t.id)));
  const pins = peoplePins(crowd.namedFigures(), { walkable: () => true });
  for (const id of ids) assert.equal(pins.filter((p) => p.ref === id).length, 1, id);
  const doc = makeDoc(), orig = doc.createElement;
  doc.createElement = (t) => { const n = orig(t); n.style = {}; return n; };
  const pose = { x: -40, z: -34, yaw: 0, pitch: 0 }; // 10 m from Peter, looking toward -z
  Object.assign(app, { layout: L, controls: { pose: () => pose, cameraY: () => 1.6 }, three: { camera: { fov: 70, aspect: 1.6 } }, ui: { mount: (n, el) => doc.body.appendChild(el) }, hooks: { register() {} }, bus: { on() {} }, interact: { state: () => ({ prompt: null }) } });
  const nt = initNametags(app, { doc, win: { innerWidth: 1280, innerHeight: 800 }, quotes: {} });
  nt.update(0.5, { mode: "WALK" }); nt.update(0.5, { mode: "WALK" });
  const l = nt.state().labels.find((x) => x.id === "peterabernathy");
  assert.equal(l.name, "Peter Abernathy · S1E1"); assert.equal(l.shown, true);
  assert.equal(nt.state().labels.find((x) => x.id === "ellazo").name, "El Lazo · S1E5");
});

test("townsfolk: 14 of 18 folk are named with an episode tag and a distinct look, 4 stay generic (the sweeper included)", () => {
  const folk = town.crowd.figures.filter((f) => f.kind === "folk");
  assert.equal(folk.length, 18);
  const named = folk.filter((f) => f.name);
  assert.equal(named.length, 14);
  for (const f of named) assert.match(f.name, /^.+ · S1E\d$/, f.id);
  const generic = folk.filter((f) => !f.name).map((f) => f.id);
  assert.equal(generic.length, 4); assert.ok(generic.includes("folk-16"));
  assert.deepEqual(Object.keys(FOLK_SHOW_LOOK).sort(), named.map((f) => f.id).sort());
  const looks = Object.values(FOLK_SHOW_LOOK);
  assert.equal(new Set(looks).size, 14, "every look differs");
  for (const k of looks) { assert.ok(SHOW_IDS.includes(k) && isNamedLook(k)); assert.ok(namedTris(k) <= 450, k); }
  assert.deepEqual(folk.find((f) => f.id === "folk-16").post.slice(3), ["sweep"]);
});

test("townsfolk: show folk get nametags inside the cast range; generic folk get none; the sweeper keeps her broom", () => {
  const { app, crowd } = mk();
  assert.equal(crowd.taggedFolk().length, 14);
  const doc = makeDoc(), orig = doc.createElement;
  doc.createElement = (t) => { const n = orig(t); n.style = {}; return n; };
  const pose = { x: 0, z: 85.5, yaw: 0, pitch: 0 };
  Object.assign(app, { layout: L, controls: { pose: () => pose, cameraY: () => 1.6 }, three: { camera: { fov: 70, aspect: 1.6 } }, ui: { mount: (n, el) => doc.body.appendChild(el) }, hooks: { register() {} }, bus: { on() {} }, interact: { state: () => ({ prompt: null }) } });
  const nt = initNametags(app, { doc, win: { innerWidth: 1280, innerHeight: 800 }, quotes: {} });
  nt.update(0.5, { mode: "WALK" });
  const labels = nt.state().labels;
  assert.equal(labels.filter((x) => x.id.startsWith("folk-")).length, 14);
  assert.ok(!labels.some((x) => ["folk-13", "folk-15", "folk-16", "folk-18"].includes(x.id)));
  assert.equal(labels.find((x) => x.id === "folk-03").name, "Kissy · S1E1");
  for (const s of crowd.sim.figures) s.id === "folk-16" && assert.equal(s.broom !== undefined, true);
});
