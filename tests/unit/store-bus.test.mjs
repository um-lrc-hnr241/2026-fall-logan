import test from "node:test";
import assert from "node:assert/strict";
import { createStore, LOCAL_KEYS } from "../../js/store.js";
import { createBus } from "../../js/bus.js";

const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test("store keys follow conv. 18", () => {
  assert.deepEqual(Object.values(LOCAL_KEYS).map((k) => k.key).sort(), ["logan3d.controls", "logan3d.found", "logan3d.loop", "logan3d.mode", "logan3d.music", "logan3d.quality", "logan3d.visited"]);
});

test("corrupt JSON never throws; fallback returned", () => {
  const local = mem({ "logan3d.music": "undefined" });
  const s = createStore({ local, session: mem({ "logan3d.music.pos": "NaN{" }) });
  assert.deepEqual(s.get("visited", []), []);
  assert.equal(s.get("loop", 0), 0);
  assert.equal(s.get("music", null), null);
  assert.equal(s.session.get("music.pos", 0), 0);
  assert.deepEqual(s.visited(), []);
});

test("wrong shapes are filtered; visited roundtrips and dedupes", () => {
  const s = createStore({ local: mem(), session: mem() });
  s.set("visited", ["build-1", 7, null, "build-1"]);
  assert.deepEqual(s.visited(), ["build-1"]);
  s.addVisited("build-2"); s.addVisited("build-2");
  assert.deepEqual(s.visited(), ["build-1", "build-2"]);
  const s2 = createStore({ local: mem(), session: mem() }); s2.set("visited", { a: 1 });
  assert.deepEqual(s2.visited(), []);
});

test("raw keys (quality, mode) are plain strings shared with gate.js", () => {
  const local = mem();
  const s = createStore({ local, session: mem() });
  s.set("quality", "low"); s.set("mode", "archive");
  assert.equal(local.m.get("logan3d.quality"), "low");
  assert.equal(local.m.get("logan3d.mode"), "archive");
  assert.equal(s.get("quality", "auto"), "low");
});

test("throwing storage (blocked, quota) is survived; unknown key is a programmer error", () => {
  const boom = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("quota"); }, removeItem() { throw new Error("x"); } };
  const s = createStore({ local: boom, session: boom });
  assert.equal(s.get("quality", "auto"), "auto");
  assert.equal(s.set("quality", "low"), false);
  s.remove("quality");
  assert.throws(() => s.get("nope"), TypeError);
});

test("globalThis storage that throws on access falls back to memory", () => {
  const s = createStore(); // node has no localStorage -> memory fallback
  assert.equal(s.set("loop", 3), true);
  assert.equal(s.get("loop"), 3);
});

test("bus: on/once/off/emit, listener errors do not break others", () => {
  const b = createBus();
  const got = [];
  b.on("place:open", (d) => got.push(["a", d]));
  b.once("place:open", (d) => got.push(["once", d]));
  const orig = console.error; console.error = () => {};
  b.on("place:open", () => { throw new Error("boom"); });
  b.on("place:open", (d) => got.push(["c", d]));
  b.emit("place:open", { id: "x" }); b.emit("place:open", { id: "y" });
  console.error = orig;
  assert.deepEqual(got.map((g) => g[0]), ["a", "once", "c", "a", "c"]);
});

test("visited, found, loop and session never reach storage; old values are removed at startup", () => {
  const old = { "logan3d.visited": '["a"]', "logan3d.found": '["b"]', "logan3d.loop": "3", "logan3d.talk": "{}", "logan3d.quality": "low", "logan3d.music": "false" };
  const local = mem(old);
  const session = mem({ "logan3d.session": "1", "logan3d.talk.session": "{}", "logan3d.music.pos": "12" });
  const s = createStore({ local, session });
  assert.deepEqual([...local.m.keys()].sort(), ["logan3d.music", "logan3d.quality"]);
  assert.deepEqual([...session.m.keys()], ["logan3d.music.pos"]);
  assert.deepEqual(s.visited(), []);
  s.addVisited("x"); s.addFound("y"); s.set("loop", 2); s.session.set("session", "1");
  assert.deepEqual(s.visited(), ["x"]);
  assert.deepEqual(s.found(), ["y"]);
  assert.equal(s.get("loop"), 2);
  assert.deepEqual([...local.m.keys()].sort(), ["logan3d.music", "logan3d.quality"]);
  assert.deepEqual([...session.m.keys()], ["logan3d.music.pos"]);
  s.session.set("music.pos", 5);
  assert.equal(session.m.get("logan3d.music.pos"), "5", "music keys still persist");
});
