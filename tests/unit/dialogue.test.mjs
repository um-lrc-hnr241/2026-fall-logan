// P3-05: dialogue data + engine tests. Same fixtures drive the Python compiler (tests/test_build_links.py).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createTalk, registerTalkHooks } from "../../js/dialogue/runtime.js";
import { createStore, TALK_KEY, SESSION_KEY } from "../../js/dialogue/store.js";

const root = path.resolve(import.meta.dirname, "../..");
const J = (p) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
const ids = J("data/dialogue/index.json").ids;
const chars = Object.fromEntries(ids.map((id) => [id, J(`data/dialogue/${id}.json`)]));
const cast = new Set(J("data/cast.json").figures.map((f) => f.id));
const thinkers = J("data/thinkers.json");
const town = new Set(J("data/town.json").places.map((p) => p.id));
const SRC = /^S[12]E(10|[1-9])\b/;
const targets = (nd) => [...nd.guards.map((g) => g.goto), ...nd.replies.map((r) => r.to)];
const fake = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

test("sample characters compiled", () => { assert.ok(ids.includes("_sample_a") && ids.includes("_sample_b")); });

test("targets exist, no dead ends, <=4 replies, start has 2+", () => {
  for (const [id, d] of Object.entries(chars)) {
    assert.ok(d.nodes[d.start], id);
    for (const [nid, nd] of Object.entries(d.nodes)) {
      assert.ok(nd.replies.length >= 1 && nd.replies.length <= 4, `${id}.${nid} replies`);
      for (const t of targets(nd)) assert.ok(t === "end" || d.nodes[t], `${id}.${nid} -> ${t}`);
    }
    assert.ok(d.nodes[d.start].replies.length >= 2);
    assert.ok(d.farewell);
  }
});

test("no orphans and at least 2 levels", () => {
  for (const [id, d] of Object.entries(chars)) {
    const depth = { [d.start]: 1 }, q = [d.start];
    if (d.returnNode) { depth[d.returnNode] = 1; q.push(d.returnNode); }
    while (q.length) { const x = q.shift(); for (const t of targets(d.nodes[x])) if (d.nodes[t] && !(t in depth)) { depth[t] = depth[x] + 1; q.push(t); } }
    for (const nid of Object.keys(d.nodes)) assert.ok(nid in depth, `${id}.${nid} orphan`);
    assert.ok(Math.max(...Object.values(depth)) >= 2, id);
  }
});

test("ids exist in cast.json (real characters) and thinkers.json; open ids are town places", () => {
  for (const [id, d] of Object.entries(chars)) {
    if (!id.startsWith("_")) assert.ok(cast.has(id), `${id} not in cast.json`);
    assert.ok(thinkers[d.thinker], `${id} thinker`);
    for (const nd of Object.values(d.nodes)) for (const r of nd.replies) {
      if (r.thinker) assert.ok(thinkers[r.thinker]);
      if (r.open) assert.ok(town.has(r.open));
    }
  }
});

test("every flag read by a guard is set somewhere", () => {
  const set = new Set();
  for (const d of Object.values(chars)) for (const nd of Object.values(d.nodes)) { nd.set.forEach((f) => set.add(f)); nd.replies.forEach((r) => r.set.forEach((f) => set.add(f))); }
  for (const [id, d] of Object.entries(chars)) for (const nd of Object.values(d.nodes)) for (const g of nd.guards) {
    if (g.if === "seen") assert.ok(set.has(g.arg), `${id}: seen(${g.arg}) never set`);
    if (g.if === "talked") assert.ok(chars[g.arg] || cast.has(g.arg), `${id}: talked(${g.arg})`);
  }
});

test("src limits, forbidden words, status values", () => {
  const bad = /\b(exams?)\b/i;
  for (const [id, d] of Object.entries(chars)) {
    assert.ok(["draft", "reviewed", "approved"].includes(d.status), id);
    assert.ok((d.overhead === "" && d.overheadSrc === "") || ((d.overheadSrc === "own" || SRC.test(d.overheadSrc)) && d.overhead.split(/\s+/).length < 25), `${id} overhead`);
    const texts = [d.name, d.overhead, d.farewell];
    for (const nd of Object.values(d.nodes)) {
      for (const b of nd.beats) {
        texts.push(b.text);
        if (b.kind === "say") assert.ok(b.text.length <= 140, `${id} long line`);
        if (b.src) assert.ok(SRC.test(b.src) && b.text.split(/\s+/).length < 25, `${id} src`);
      }
      nd.replies.forEach((r) => texts.push(r.text));
      texts.push(...nd.notes);
    }
    for (const t of texts) assert.ok(!bad.test(t), `${id}: forbidden word in "${t}"`);
  }
});

test("200 random walks per sample character all finish", () => {
  for (const id of ids) {
    const r = rng(7);
    for (let w = 0; w < 200; w++) {
      const talk = createTalk({ store: createStore(fake(), fake()), chars, world: { visited: () => r() < 0.5, loop: () => 1 + Math.floor(r() * 3) } });
      let v = talk.begin(id), steps = 0;
      while (!v.ended) { assert.ok(++steps < 60, `${id} walk ${w} did not finish`); v = talk.choose(Math.floor(r() * v.replies.length)); }
      assert.equal(v.farewell, chars[id].farewell);
    }
  }
});

test("flags persist within one page load; a reload (new store) is a fresh visit and nothing is written to storage", () => {
  const ls = fake(), ss = fake();
  const store = createStore(ls, ss);
  let talk = createTalk({ store, chars });
  let v = talk.begin("_sample_a");
  assert.equal(v.node, "start");
  v = talk.choose(1); // -> loop (sets askedLoop)
  assert.equal(v.node, "loop");
  talk.leave();
  assert.equal(ls.m.size, 0, "no localStorage write");
  assert.equal(ss.m.size, 0, "no sessionStorage write");
  // same page: return line
  talk = createTalk({ store, chars });
  assert.deepEqual(store.get("_sample_a").flags.sort(), ["_sample_a.askedLoop", "_sample_a.first"]);
  v = talk.begin("_sample_a");
  assert.equal(v.node, "return_visit");
  assert.match(v.beats.find((b) => b.kind === "say").text, /Back again/);
  talk.leave();
  // reload: new store over the same storages starts empty
  const store2 = createStore(ls, ss);
  assert.equal(store2.get("_sample_a").n, 0);
  assert.equal(createTalk({ store: store2, chars }).begin("_sample_a").node, "start");
  // guards read the world: visited(build-3) redirects the return visit
  talk = createTalk({ store, chars, world: { visited: (b) => b === "build-3" } });
  assert.equal(talk.begin("_sample_a").node, "thanks");
});

test("old talk values left by earlier versions are removed at startup", () => {
  const ls = fake(), ss = fake();
  ls.setItem(TALK_KEY, JSON.stringify({ _sample_a: { n: 3, flags: ["x"], last: "start", t: 1 } }));
  ss.setItem(SESSION_KEY, JSON.stringify({ greeted: ["_sample_a"] }));
  ls.setItem("logan3d.quality", "low");
  const store = createStore(ls, ss);
  assert.equal(ls.getItem(TALK_KEY), null);
  assert.equal(ss.getItem(SESSION_KEY), null);
  assert.equal(ls.getItem("logan3d.quality"), "low", "settings are kept");
  assert.equal(store.get("_sample_a").n, 0);
  assert.equal(store.greeted("_sample_a"), false);
  assert.doesNotThrow(() => createStore({ removeItem() { throw new Error("blocked"); } }, null));
});

test("talked() guard", () => {
  const talk = createTalk({ store: createStore(fake(), fake()), chars });
  talk.begin("_sample_b"); talk.leave();
  talk.begin("_sample_a");
  const v = talk.choose(2);
  assert.equal(v.node, "recog_b");
});

test("hooks register talk.state and talk.reset", () => {
  const reg = new Map();
  const app = { hooks: { register: (n, f) => reg.set(n, f) } };
  const talk = createTalk({ store: createStore(fake(), fake()), chars });
  registerTalkHooks(app, talk);
  assert.equal(reg.get("talk.state")(), null);
  talk.begin("_sample_a");
  assert.equal(reg.get("talk.state")().node, "start");
  reg.get("talk.reset")();
  assert.equal(reg.get("talk.state")(), null);
});

test("bad .dlg fixtures are rejected with clear messages", () => {
  const run = (f) => spawnSync("python3", ["-I", path.join(root, "tools/build_dialogue.py"), "--check", path.join(root, "tests/fixtures", f)], { encoding: "utf8" });
  const g = run("dlg_bad_graph.dlg"), c = run("dlg_bad_content.dlg");
  assert.equal(g.status, 1); assert.equal(c.status, 1);
  for (const m of [/no such node 'nowhere'/, /dead end/, /orphan/, /6|5 replies/, /opens build-1 for thinker 'milton'/]) assert.match(g.stderr, m);
  for (const m of [/forbidden word 'exam'/, /status 'FINAL'/, /S1E1..S2E10/, /143 characters/]) assert.match(c.stderr, m);
});

test("guard target 'end' is rejected (replies may use -> end)", () => {
  const r = spawnSync("python3", ["-I", path.join(root, "tools/build_dialogue.py"), "--check", path.join(root, "tests/fixtures/dlg_bad_guard_end.dlg")], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /guard target 'end' is not a node; use a reply -> end/);
});
