// P3-14: landmarks (triggers, hysteresis, found saved once, requires, action registry, prompts not counted, verbs) with no DOM.
import test from "node:test";
import assert from "node:assert/strict";
import { createLandmarks, createHash, normalize, storeFound, promptModel, promptText, VERBS, ACTION_NAMES, CELL, radiusFromTown } from "../../js/interact/landmarks.js";
import { compassMarks } from "../../js/ui/compass.js";
import { createStore } from "../../js/store.js";
import { createPicker } from "../../js/interact/pick.js";

const fake = () => { const m = new Map(); let writes = 0; return { m, get writes() { return writes; }, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { writes++; m.set(k, String(v)); }, removeItem: (k) => void m.delete(k) }; };
const mk = (over = []) => {
  const local = fake(), store = createStore({ local, session: fake() });
  const opened = [], events = [];
  const card = { open: (c) => (opened.push(c), true), close() { this.isOpenV = false; }, isOpen() { return this.isOpenV !== false && opened.length > 0; } };
  const items = [
    { id: "a", label: "the well", pos: [0, 0], trigger: "press", radius: 5, discover: 15, card: { title: "A", body: "x" } },
    { id: "b", label: "the bench", pos: [100, 0], trigger: "press", verb: "sit", radius: 4, requires: ["a"] },
    { id: "c", label: "the gate", pos: [0, 200], trigger: "enter", radius: 6, actions: [{ type: "mark" }] },
    { id: "d", label: "the ridge", pos: [300, 0], trigger: "look", verb: "listen", radius: 10 },
    ...over,
  ];
  const lm = createLandmarks({ items, found: storeFound(store), ui: { card }, emit: (n, p) => events.push([n, p]) });
  return { lm, store, local, opened, events, card };
};
const P = (x, z, yaw = 0) => ({ x, z, yaw });

test("normalize keeps good entries, defaults trigger/verb/radius, drops bad ones", () => {
  assert.equal(normalize({ id: "", label: "x", pos: [0, 0] }), null);
  assert.equal(normalize({ id: "x", label: "x", pos: ["a", 0] }), null);
  const n = normalize({ id: "x", label: "x", pos: [1, 2], trigger: "weird", verb: "weird" });
  assert.deepEqual([n.trigger, n.verb, n.radius, n.x, n.z], ["press", "look", 6, 1, 2]);
});

test("spatial hash: 128 m cells, items found by their cell only", () => {
  assert.equal(CELL, 128);
  const h = createHash([normalize({ id: "p", label: "p", pos: [10, 10] }), normalize({ id: "q", label: "q", pos: [400, 10] })]);
  assert.deepEqual(h.query(12, 12).map((i) => i.id), ["p"]);
  assert.deepEqual(h.query(401, 9).map((i) => i.id), ["q"]);
  assert.deepEqual(h.query(-500, -500), []);
});

test("press trigger: prompt inside the radius, none outside, no view cone needed", () => {
  const { lm } = mk(), pr = lm.provider();
  assert.equal(pr.pick(P(0, 4.5, 3), null).id, "a"); // facing away is fine
  assert.equal(pr.pick(P(0, 6), null), null);
});

test("hysteresis: the prompt starts at radius, keeps out to radius + 1, then drops", () => {
  const pr = mk().lm.provider();
  assert.equal(pr.pick(P(0, 5.5), null), null, "not started");
  assert.equal(pr.pick(P(0, 5.5), "a").id, "a", "kept");
  assert.equal(pr.pick(P(0, 6.2), "a"), null, "dropped");
});

test("look trigger: needs the view cone, keeps in the wider cone", () => {
  const pr = mk().lm.provider(), at = (yaw, cur) => pr.pick(P(300, 8, yaw), cur);
  assert.equal(at(0, null).id, "d"); // looking north (-z)... target is at z=0, we stand at z=8: ahead
  assert.equal(at(Math.PI, null), null); // facing away
  const edge = (40 * Math.PI) / 180;
  assert.equal(at(edge, null), null, "40 deg is outside the 35 deg start cone");
  assert.equal(at(edge, "d").id, "d", "but inside the 45 deg keep cone");
});

test("enter trigger: actions run once on entering, again only after leaving (with exit hysteresis)", () => {
  const { lm, store } = mk();
  assert.deepEqual(lm.update(P(0, 190)).entered, []);
  assert.deepEqual(lm.update(P(0, 195)).entered, ["c"]);
  assert.deepEqual(lm.update(P(0, 195)).entered, [], "no repeat while inside");
  assert.deepEqual(lm.update(P(0, 192.5)).entered, [], "just outside the radius but inside exit pad: still inside");
  lm.update(P(0, 180));
  assert.deepEqual(lm.update(P(0, 196)).entered, ["c"]);
  assert.ok(store.found().includes("c"));
});

test("an enter landmark never prompts", () => { assert.equal(mk().lm.provider().pick(P(0, 200), null), null); });

test("found: marked by discover radius, kept in memory only, forgotten on reload", () => {
  const { lm, store, local, events } = mk();
  lm.update(P(0, 12));
  assert.deepEqual(store.found(), ["a"]);
  lm.update(P(0, 10)); lm.update(P(0, 3)); lm.activate(lm.get("a"));
  assert.equal(local.writes, 0, "found never touches localStorage");
  assert.equal(events.filter(([n]) => n === "landmark:found").length, 1);
  const again = createStore({ local, session: fake() }); // reload: same storage, fresh visit
  assert.deepEqual(again.found(), []);
  const lm2 = createLandmarks({ items: [{ id: "a", label: "x", pos: [0, 0] }], found: storeFound(again) });
  assert.equal(lm2.markFound("a"), true, "found again after reload (nothing remembered)");
});

test("found list: wrong shapes and duplicates are filtered; old stored values are removed", () => {
  const local = fake(); local.setItem("logan3d.found", JSON.stringify(["a", "b"]));
  const st = createStore({ local, session: fake() });
  assert.deepEqual(st.found(), []);
  assert.equal(local.getItem("logan3d.found"), null);
  st.set("found", ["a", 3, "a", null, "b"]);
  assert.deepEqual(st.found(), ["a", "b"]);
});

test("requires chains: hidden and undiscoverable until the earlier one is found", () => {
  const { lm } = mk(), pr = lm.provider();
  assert.equal(pr.pick(P(100, 2), null), null, "b hidden before a");
  lm.update(P(100, 2));
  assert.ok(!lm.foundIds().includes("b"));
  assert.deepEqual(lm.activate(lm.get("b")), [], "activation refused");
  lm.update(P(0, 10)); // finds a
  assert.equal(pr.pick(P(100, 2), null).id, "b");
  lm.update(P(100, 2));
  assert.ok(lm.foundIds().includes("b"));
});

test("action registry: card and mark are real, the rest are registered stubs", () => {
  const { lm, opened } = mk();
  assert.deepEqual(lm.actions().sort(), [...ACTION_NAMES].sort());
  assert.ok(!lm.isStub("card") && !lm.isStub("mark"));
  for (const n of ["dialogue", "event", "travel", "board"]) assert.ok(lm.isStub(n), n);
  const out = lm.activate(lm.get("a"));
  assert.deepEqual(out, [{ type: "card", ok: true, stub: false }]);
  assert.equal(opened[0].title, "A");
  lm.register("event", () => true);
  const x = createLandmarks({ items: [{ id: "z", label: "z", pos: [0, 0], actions: [{ type: "event" }, { type: "travel" }, { type: "nope" }] }], found: storeFound(createStore({ local: fake(), session: fake() })) });
  assert.deepEqual(x.activate(x.get("z")).map((r) => [r.type, r.ok, r.stub]), [["event", false, true], ["travel", false, true], ["nope", false, true]]);
});

test("verbs: sit, pull, listen and look each word the prompt", () => {
  assert.deepEqual(Object.keys(VERBS).sort(), ["listen", "look", "pull", "sit"]);
  for (const [v, w] of [["sit", "E · Sit at the bench"], ["pull", "E · Pull the lever"], ["listen", "E · Listen at the ridge"], ["look", "E · Look at the well"]]) {
    const it = normalize({ id: v, label: w.split(/ (at |)/).length ? w.replace(/^E · (Sit at|Pull|Listen at|Look at) /, "") : "", pos: [0, 0], verb: v });
    assert.equal(promptText(it), w);
    const m = promptModel(it);
    assert.deepEqual([m.kind, m.key, m.coming, m.text], ["landmark", "E", false, w]);
  }
});

test("landmark prompts are never counted as places (the visited counter is untouched)", () => {
  const { lm, store } = mk();
  lm.update(P(0, 3)); lm.activate(lm.get("a"));
  assert.deepEqual(store.visited(), [], "visited (the 'n of N places' list) stays empty");
  assert.ok(!store.get("visited", null));
  assert.equal(promptModel(lm.get("a")).kind, "landmark");
});

test("shared picker: a place or person wins a tie against a landmark", () => {
  const lm = mk().lm;
  const place = { kind: "place", pick: (p) => ({ kind: "place", id: "pl", ref: { id: "pl" }, dist: 4.8, angle: 0, score: 0.9 }), model: () => ({}) };
  const picker = createPicker([place, lm.provider()]);
  assert.equal(picker.pick(P(0, 4.6), null).kind, "place");
  assert.equal(createPicker([lm.provider()]).pick(P(0, 4.6), null).kind, "landmark");
});

test("far from town is measured from ORIGIN [0, 23]", () => {
  const { lm } = mk();
  assert.equal(radiusFromTown(0, 23), 0);
  assert.ok(!lm.isFar(P(0, 100)));
  assert.ok(lm.isFar(P(0, 175)) && !lm.isFar(P(0, 173)));
  lm.setFarR(50); assert.ok(lm.isFar(P(0, 100)));
});

test("a card closes when you walk away from its landmark", () => {
  const { lm, card } = mk();
  lm.activate(lm.get("a")); assert.ok(card.isOpen());
  lm.update(P(0, 3)); assert.ok(card.isOpen());
  lm.update(P(0, 12)); assert.ok(!card.isOpen());
});

test("compass: town tick bearing and facing", () => {
  const north = compassMarks({ x: 0, z: 500, yaw: 0 }); // town is due north of here, we face north
  assert.ok(Math.abs(north.find((m) => m.id === "town").at - 0.5) < 0.01);
  assert.ok(north.find((m) => m.id === "N"));
  const south = compassMarks({ x: 0, z: 500, yaw: Math.PI });
  assert.ok(!south.find((m) => m.id === "town"), "behind you: not on the strip");
  assert.ok(south.find((m) => m.id === "S"));
  const left = compassMarks({ x: 0, z: 500, yaw: 0.3 }); // turned left: town drifts right
  assert.ok(left.find((m) => m.id === "town").at > 0.5);
});

test("per-frame: no storage reads after init, found never written and forgotten on reload", () => {
  const local = fake(), store = createStore({ local, session: fake() });
  let gets = 0;
  const spy = { ...local, getItem: (k) => (gets++, local.getItem(k)), setItem: (k, v) => local.setItem(k, v), removeItem: (k) => local.removeItem(k) };
  const st = createStore({ local: spy, session: fake() });
  const lm = createLandmarks({ items: [{ id: "a", label: "a", pos: [5000, 0], radius: 5, discover: 15 }], found: storeFound(st) });
  gets = 0;
  for (let i = 0; i < 1000; i++) { lm.update(P(0, 0)); lm.foundIds(); }
  assert.equal(gets, 0);
  lm.update(P(5000, 0)); lm.update(P(5000, 0));
  assert.equal(local.writes, 0);
  assert.deepEqual(lm.foundIds(), ["a"]);
  const again = createLandmarks({ items: [{ id: "a", label: "a", pos: [5000, 0], radius: 5 }], found: storeFound(createStore({ local, session: fake() })) });
  assert.deepEqual(again.foundIds(), []);
});
