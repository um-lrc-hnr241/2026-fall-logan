// P3-02: loadData (js/data.js), layout.cast(), data/cast.json, bus events.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadData } from "../../js/data.js";
import { createLayout } from "../../js/world/layout.js";
import { BUS_EVENTS } from "../../js/bus.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url), "utf8"));

test("loadData fetches data/<name>.json with cache:no-cache and returns the parsed JSON", async () => {
  const calls = [];
  const fetch = async (url, init) => { calls.push([url, init]); return { ok: true, json: async () => ({ a: 1 }) }; };
  assert.deepEqual(await loadData("cast", null, { fetch }), { a: 1 });
  assert.deepEqual(await loadData("dialogue/dolores.json", null, { fetch }), { a: 1 });
  assert.deepEqual(calls.map((c) => c[0]), ["data/cast.json", "data/dialogue/dolores.json"]);
  for (const c of calls) assert.deepEqual(c[1], { cache: "no-cache" });
});

test("loadData returns the fallback on HTTP errors, network errors and bad JSON; never throws", async () => {
  assert.equal(await loadData("x", "fb", { fetch: async () => ({ ok: false }) }), "fb");
  assert.equal(await loadData("x", "fb", { fetch: async () => { throw new Error("net"); } }), "fb");
  assert.equal(await loadData("x", "fb", { fetch: async () => ({ ok: true, json: async () => { throw new SyntaxError("bad"); } }) }), "fb");
  assert.equal(await loadData("x", undefined, { fetch: async () => ({ ok: false }) }), null);
});

test("data/cast.json lists the approved first-wave cast and layout.cast() returns [] until setCast", () => {
  const cast = JSON.parse(readFileSync(new URL("../../data/cast.json", import.meta.url), "utf8"));
  assert.equal(cast.figures.length, 32); // cast27: the first ten, then the placeholders, then five scene figures
  assert.deepEqual(cast.figures.slice(0, 10).map((f) => f.id), ["dolores", "teddy", "mib", "maeve", "clementine", "hector", "armistice", "lawrence", "william", "logan"]);
  const L = createLayout(town);
  assert.deepEqual(L.cast(), []);
  L.setCast(cast);
  assert.deepEqual(L.cast().slice(0, 10).map((f) => f.id), ["dolores", "teddy", "mib", "maeve", "clementine", "hector", "armistice", "lawrence", "william", "logan"]);
});

test("layout.setCast stores fresh copies, accepts an array or {figures}, and rejects missing or duplicate ids", () => {
  const L = createLayout(town);
  const src = [{ id: "dolores", name: "Dolores", look: "x", route: null }];
  L.setCast({ figures: src });
  const a = L.cast();
  assert.deepEqual(a, src);
  a[0].name = "changed"; src[0].id = "mutated";
  assert.equal(L.cast()[0].name, "Dolores"); assert.equal(L.cast()[0].id, "dolores");
  L.setCast([{ id: "a" }, { id: "b" }]);
  assert.equal(L.cast().length, 2);
  assert.throws(() => L.setCast([{ id: "a" }, { id: "a" }]), /duplicate/);
  assert.throws(() => L.setCast([{ name: "x" }]), /id/);
  assert.equal(L.cast().length, 2, "a rejected set changes nothing");
  assert.deepEqual(createLayout(town).cast(), [], "casts are per layout");
});

test("bus lists the P3-02 events next to the old ones", () => {
  const want = ["map:open", "map:close", "place:select", "place:open", "walk:start", "mode:exit", "mode:enter", "dialogue:open", "dialogue:close", "player:jump", "player:land", "landmark:near", "landmark:found", "landmark:used", "train:call", "train:approach", "train:arrived", "train:departing", "train:gone", "ride:board", "ride:leg", "ride:alight"];
  assert.deepEqual([...BUS_EVENTS], want);
  assert.ok(Object.isFrozen(BUS_EVENTS));
});
