// P3-02: the one picker (js/interact/pick.js) behind the prompt. The tested place picker stays as it is (interact-places.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { buildPlaces, pickPlace, SWITCH_MARGIN } from "../../js/interact/places.js";
import { promptModel, createPrompter } from "../../js/interact/prompt.js";
import { createPicker, placeProvider, radialProvider, TIE_M, PRIORITY, TALK_RADIUS, TALK_KEEP } from "../../js/interact/pick.js";
import { installHooks } from "../../js/hooks.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const layout = createLayout(town);
const places = buildPlaces(layout);

// a person standing `d` metres straight ahead of pose (yaw 0 looks -z)
const person = (id, x, z) => ({ id, x, z });
const talkers = (list) => radialProvider({ kind: "talk", items: () => list, model: (it) => ({ id: it.id, kind: "talk", key: "E", action: `Talk to ${it.id}`, label: it.id, sub: null, coming: false, text: `Talk to ${it.id}` }) });
const landmarks = (list) => radialProvider({ kind: "landmark", items: () => list, radius: 4, keep: 5, model: (it) => ({ id: it.id, kind: "landmark", text: it.id }) });

test("place provider through the picker equals pickPlace on a grid of poses (same hit, same score)", () => {
  const picker = createPicker([placeProvider(places, promptModel)]);
  let hits = 0;
  for (let x = -40; x <= 40; x += 4) for (let z = -10; z <= 90; z += 5) for (let yaw = 0; yaw < 6.3; yaw += 1.05) {
    const pose = { x, z, yaw }, a = pickPlace(places, pose), b = picker.pick(pose);
    assert.equal(b && b.id, a && a.place.id);
    if (a) { hits++; assert.equal(b.kind, "place"); assert.equal(b.score, a.score); assert.equal(b.ref, a.place); }
  }
  assert.ok(hits > 10, "the grid actually hits places");
});

test("hysteresis: a person is picked at 3.5 m ahead, kept out to 4.5 m, dropped beyond, and a fresh pick needs 3.5 again", () => {
  const p = person("dolores", 0, -3.4);
  const picker = createPicker([talkers([p])]);
  assert.equal(TALK_RADIUS, 3.5); assert.equal(TALK_KEEP, 4.5);
  let cur = null;
  const at = (dist) => { p.z = -dist; const h = picker.pick({ x: 0, z: 0, yaw: 0 }, cur); cur = h ? { kind: h.kind, id: h.id } : null; return h; };
  assert.ok(at(3.4));
  assert.ok(at(4.4), "kept past the start radius");
  assert.equal(at(4.6), null, "dropped beyond the keep radius");
  assert.equal(at(4.0), null, "not re-picked at 4.0 (start radius is 3.5)");
  assert.ok(at(3.0));
});

test("hysteresis: a challenger must beat the current pick by SWITCH_MARGIN", () => {
  const a = person("a", 0, -2), b = person("b", 0.1, -2.1);
  const picker = createPicker([talkers([a, b])]);
  const pose = { x: 0, z: 0, yaw: 0 };
  const first = picker.pick(pose, { kind: "talk", id: "b" });
  assert.equal(first.id, "b", "b is current and a is not better by the margin");
  a.z = -0.2; // a is now far ahead on score
  const next = picker.pick(pose, { kind: "talk", id: "b" });
  assert.equal(next.id, "a");
  assert.ok(SWITCH_MARGIN === 0.25);
});

test("tie rule: place over person over landmark when within 0.5 m; a clearly nearer person or landmark wins", () => {
  assert.ok(PRIORITY.place < PRIORITY.talk && PRIORITY.talk < PRIORITY.landmark);
  const door = places.find((p) => p.id === "build-3");
  const pose = { ...layout.approach("build-3") }; // standing at the door facing it
  const ahead = (d) => ({ x: pose.x - Math.sin(pose.yaw) * d, z: pose.z - Math.cos(pose.yaw) * d });
  const pt = ahead(0.3); // 0.3 m from the approach point, dead ahead: within TIE_M of the place at distance 0
  const both = createPicker([placeProvider(places, promptModel), talkers([person("npc", pt.x, pt.z)]), landmarks([person("lm", pt.x, pt.z)])]);
  assert.equal(both.pick(pose).id, door.id, "place beats person and landmark inside the tie margin");
  const noPlace = createPicker([talkers([person("npc", pt.x, pt.z)]), landmarks([person("lm", pt.x, pt.z)])]);
  assert.equal(noPlace.pick(pose).id, "npc", "person beats landmark");
  // outside the margin the nearer one wins: the person is 0.5+ m closer than the place (place 3 m back)
  const back = { x: pose.x + Math.sin(pose.yaw) * 3, z: pose.z + Math.cos(pose.yaw) * 3, yaw: pose.yaw };
  const pt2 = { x: back.x - Math.sin(back.yaw) * 1, z: back.z - Math.cos(back.yaw) * 1 };
  const far = createPicker([placeProvider(places, promptModel), talkers([person("npc", pt2.x, pt2.z)])]);
  const h = far.pick(back);
  assert.equal(h.id, "npc", "a person 2 m nearer than the door wins");
  assert.ok(TIE_M === 0.5);
});

test("people ignore pose.y (jumping or standing on a deck changes nothing); ground distance only", () => {
  const p = person("p", 0, -3);
  const picker = createPicker([talkers([p])]);
  const flat = picker.pick({ x: 0, z: 0, yaw: 0 }), high = picker.pick({ x: 0, z: 0, yaw: 0, y: 40, pitch: 0.4 });
  assert.equal(flat.id, "p");
  assert.deepEqual({ ...high }, { ...flat });
  const src = readFileSync(new URL("../../js/interact/pick.js", import.meta.url), "utf8");
  assert.ok(!/pose\.y\b/.test(src.replace(/\/\/.*$/gm, "")), "pick.js never reads pose.y");
});

test("a person behind you or outside the cone is not picked", () => {
  const picker = createPicker([talkers([person("p", 0, 3)])]);
  assert.equal(picker.pick({ x: 0, z: 0, yaw: 0 }), null, "behind");
  assert.equal(picker.pick({ x: 0, z: 0, yaw: Math.PI }).id, "p", "turned around");
});

test("prompt.js consumes the picker: no direct pickPlace call; places behave as before; other kinds join via addProvider", () => {
  const src = readFileSync(new URL("../../js/interact/prompt.js", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
  assert.ok(!/pickPlace\(/.test(src), "prompt.js does not call pickPlace");
  assert.ok(/createPicker\(/.test(src));
  const shown = [];
  const pose = { ...layout.approach("build-3") };
  const pr = createPrompter({ places, pose: () => pose, enabled: () => true, show: (m) => shown.push(m) });
  pr.update(); pr.update();
  assert.equal(pr.current().id, "build-3");
  assert.equal(pr.kind(), "place");
  assert.equal(shown.length, 1, "reported once");
  assert.deepEqual(shown[0], promptModel(places.find((p) => p.id === "build-3")));
  const pt = { x: pose.x - Math.sin(pose.yaw) * 2, z: pose.z - Math.cos(pose.yaw) * 2 };
  pr.reset();
  const np = person("npc", pt.x, pt.z);
  pr.addProvider(talkers([np]));
  pr.update();
  assert.equal(pr.kind(), "place", "the door still wins the tie");
  const yaw0 = pose.yaw; // move 4.5 m out along the door's facing and turn back: door out of reach, the person 2.5 m ahead
  pose.x -= Math.sin(yaw0) * 4.5; pose.z -= Math.cos(yaw0) * 4.5; pose.yaw = yaw0 + Math.PI;
  pr.update();
  assert.equal(pr.kind(), "talk");
  assert.equal(pr.current().id, "npc");
  assert.equal(pr.model().text, "Talk to npc");
});

function fakeApp(prompter) {
  return {
    layout, mode: { current: "WALK" }, store: { visited: () => [] },
    three: { camera: {}, renderer: { info: { render: {}, memory: {} } } },
    controls: { pose: () => ({}) },
    interact: { state: () => ({ prompt: prompter.current() ? prompter.current().id : null, readerOpen: false, visited: [], loop: 1, door: null }), promptKind: () => prompter.kind() },
  };
}

test("__logan.state().prompt stays the place id and gains promptKind; null when nothing is picked", () => {
  const pose = { ...layout.approach("build-4") };
  const pr = createPrompter({ places, pose: () => pose, enabled: () => true });
  const win = {};
  installHooks(fakeApp(pr), { obs: true, test: false, biome: true, crowd: true }, win);
  pr.update();
  let s = win.__logan.state();
  assert.equal(s.prompt, "build-4");
  assert.equal(s.promptKind, "place");
  pr.reset();
  s = win.__logan.state();
  assert.equal(s.prompt, null);
  assert.equal(s.promptKind, null);
});
