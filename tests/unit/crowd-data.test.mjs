import test from "node:test";
import assert from "node:assert/strict";
import { L, town, obstacleList, BODY } from "./crowd-helpers.mjs";
import { distanceToCollider } from "../../js/world/layout.js";
import { FOLK_IDS } from "../../js/world/crowd-looks-folk.js";
import { buildCrowdGeometry } from "../../js/world/crowd.js";

const crowd = L.crowd();
const obstacles = obstacleList();
const places = L.places();
const hosts = places.filter((p) => p.kind === "host");
const inBounds = (x, z) => x >= L.bounds.x[0] && x <= L.bounds.x[1] && z >= L.bounds.z[0] && z <= L.bounds.z[1];
const nodes = new Map(crowd.graph.nodes.map((n) => [n.id, n]));
const edgeSamples = (a, b, step = 0.25) => { const len = Math.hypot(b.x - a.x, b.z - a.z), k = Math.max(1, Math.ceil(len / step)), out = []; for (let j = 0; j <= k; j++) out.push([a.x + ((b.x - a.x) * j) / k, a.z + ((b.z - a.z) * j) / k]); return out; };
const doorLines = places.filter((p) => p.kind === "building" && p.variant !== "arch").map((p) => ({ id: p.id, a: [p.x + Math.sin(p.rot) * p.d / 2, p.z + Math.cos(p.rot) * p.d / 2], b: [p.x + Math.sin(p.rot) * (p.d / 2 + 2.5), p.z + Math.cos(p.rot) * (p.d / 2 + 2.5)] }));
const segDist = (a, b, p) => { const ex = b[0] - a[0], ez = b[1] - a[1], l2 = ex * ex + ez * ez, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / l2)) : 0; return Math.hypot(p[0] - a[0] - t * ex, p[1] - a[1] - t * ez); };
const cross = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
const DWELL = ["visit", "lean", "open"], LANE = ["lane", "cross", "open", "exit"];

test("crowd data has only the schema's keys; figures reference real looks; a walker has a speed, a post has a spot", () => {
  assert.deepEqual(Object.keys(crowd).sort(), ["anchors", "figures", "graph"]);
  const ids = new Set();
  for (const f of crowd.figures) {
    assert.ok(!ids.has(f.id), "unique id " + f.id); ids.add(f.id);
    assert.deepEqual(Object.keys(f).filter((k) => !["id", "kind", "look", "tiers", "react", "name", "speed", "with", "post"].includes(k)), []);
    assert.ok(f.post ? Array.isArray(f.post) : f.speed >= 1.1 && f.speed <= 1.5, `${f.id}: a post, or a speed of 1.1-1.5 m/s`);
    if (f.kind === "folk") assert.ok(FOLK_IDS.includes(f.look), f.look);
    assert.ok(f.tiers.every((t) => ["low", "medium", "high"].includes(t)));
    if (f.with) { const lead = crowd.figures.find((g) => g.id === f.with); assert.ok(lead && !lead.with && !lead.post, f.id + " walks with a walker"); assert.ok(lead.tiers.every((t) => f.tiers.includes(t)) || f.tiers.every((t) => lead.tiers.includes(t)), "pair members share tiers"); }
  }
  assert.ok(crowd.anchors.station && crowd.anchors.station.length === 2);
  assert.ok(crowd.figures.filter((f) => f.with).length >= 2, "a few pairs walk together");
});

test("tier counts: 6 / 12 / 18 folk", () => {
  const n = (t) => crowd.figures.filter((f) => f.kind === "folk" && f.tiers.includes(t)).length;
  assert.deepEqual([n("low"), n("medium"), n("high")], [6, 12, 18]);
});

test("the cast is townsfolk only in C1: no non-park id anywhere in the crowd block", () => {
  assert.ok(!/ford|bernard|delos|mesa|lab\b/i.test(JSON.stringify(crowd)));
  assert.ok(crowd.figures.every((f) => f.kind === "folk"));
});

test("the walk graph is one connected graph with several exits, destinations of every kind, and no two lanes alike", () => {
  const adj = new Map([...nodes.keys()].map((k) => [k, []]));
  for (const [a, b] of crowd.graph.edges) { adj.get(a).push(b); adj.get(b).push(a); }
  const seen = new Set(), todo = [crowd.graph.nodes[0].id];
  while (todo.length) { const k = todo.pop(); if (!seen.has(k)) { seen.add(k); todo.push(...adj.get(k)); } }
  assert.equal(seen.size, nodes.size, "connected");
  const kinds = (k) => crowd.graph.nodes.filter((n) => n.k === k).length;
  assert.ok(kinds("exit") >= 3 && kinds("visit") >= 12 && kinds("lean") >= 8 && kinds("open") >= 6, "exits, shop doors, walls to lean on, open spots");
  const crossings = crowd.graph.nodes.filter((n) => n.k === "cross" && n.x < 0).map((n) => n.z);
  assert.ok(crossings.length >= 4 && crossings.every((z) => z < 80), "street crossings, none at the gate: " + crossings.join(","));
});

test("every graph edge, sampled every 0.25 m, is in bounds and at least 0.75 m (hat-brim body 0.45 + margin; 0.65 for a lean spot against a wall) from every crowd obstacle", () => {
  for (const [a, b] of crowd.graph.edges) {
    const A = nodes.get(a), B = nodes.get(b), lean = A.k === "lean" || B.k === "lean";
    for (const [x, z] of edgeSamples(A, B)) {
      assert.ok(inBounds(x, z), `${a}-${b} (${x.toFixed(2)},${z.toFixed(2)}) in bounds`);
      for (const o of obstacles) {
        if (o.type === "fence" || o.type === "host") continue; // hosts: their own 1.5 m centre rule below
        const need = lean ? 0.65 : 0.75;
        assert.ok(distanceToCollider(o, x, z) >= need - 1e-6, `${a}-${b} (${x.toFixed(2)},${z.toFixed(2)}) is ${distanceToCollider(o, x, z).toFixed(2)} m from ${o.id} (${o.type})`);
      }
    }
  }
});

test("the obstacle list covers walls, porch posts, barrels, crates, lamps, troughs, the well, hosts and the standing figures", () => {
  const types = new Set(obstacles.map((o) => o.type));
  for (const t of ["building", "post", "barrel", "crate", "lamp", "trough", "well", "host"]) assert.ok(types.has(t), "has " + t);
  if (typeof L.crowdObstacles === "function") {
    assert.ok(types.has("folk"), "standing figures");
    const trough = obstacles.find((o) => o.type === "trough");
    assert.equal(trough.kind, "rect", "the trough is the 1.9 x 0.7 box, not a circle");
    assert.ok(obstacles.filter((o) => o.type === "host").every((o) => o.r > 1), "hosts have a keep-out radius");
    assert.equal(obstacles.filter((o) => o.type === "post").length, 8 * 4 - 0, "four porch posts on each of the 8 frontages that have a porch (build-7 is a gray box)");
  }
});

test("standing figures: >= 0.65 m clear of barrels, crates, posts and walls, >= 1.0 m from every lane, on a deck, facing the street or each other", () => {
  const decks = L.boardwalks();
  for (const f of crowd.figures.filter((g) => g.post)) {
    const [x, z, deg] = f.post;
    assert.ok(inBounds(x, z));
    for (const o of obstacles) { if (o.owner === f.id || o.id === "folk:" + f.id) continue; assert.ok(distanceToCollider(o, x, z) >= 0.65 - 1e-6, `${f.id} is ${distanceToCollider(o, x, z).toFixed(2)} m from ${o.id}`); }
    for (const [a, b] of crowd.graph.edges) { const A = nodes.get(a), B = nodes.get(b); if (!LANE.includes(A.k) || !LANE.includes(B.k)) continue; assert.ok(segDist([A.x, A.z], [B.x, B.z], [x, z]) >= 1.0, `${f.id} is ${segDist([A.x, A.z], [B.x, B.z], [x, z]).toFixed(2)} m from lane ${a}-${b}`); }
    assert.ok(decks.some((d) => x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1), f.id + " stands on a deck");
    const yaw = (deg * Math.PI) / 180, fx = Math.sin(yaw);
    assert.ok(Math.sign(fx) === -Math.sign(x) && Math.abs(fx) > 0.9, f.id + " faces the street (toward x = 0)");
  }
});

test("no dwell spot faces a wall closer than 1.5 m or a lamp post closer than 1.2 m; none stands in the door-to-reading-point line", () => {
  const faceOf = (n) => (n.face !== undefined ? (n.face * Math.PI) / 180 : Math.atan2(n.look[0] - n.x, n.look[1] - n.z));
  for (const n of crowd.graph.nodes.filter((q) => DWELL.includes(q.k))) {
    const yaw = faceOf(n), dx = Math.sin(yaw), dz = Math.cos(yaw);
    for (let s = 0.2; s <= 1.5; s += 0.1) {
      const x = n.x + dx * s, z = n.z + dz * s;
      for (const o of obstacles) {
        if (o.type === "building" || o.type === "fence") assert.ok(distanceToCollider(o, x, z) > 0.05, `${n.id} faces the ${o.id} wall at ${s.toFixed(1)} m`);
        if (o.type === "lamp" && s <= 1.2) assert.ok(distanceToCollider(o, x, z) > 0.05, `${n.id} faces lamp ${o.id} at ${s.toFixed(1)} m`);
      }
    }
    for (const d of doorLines) assert.ok(segDist(d.a, d.b, [n.x, n.z]) >= 1.2 - 1e-6, `${n.id} is ${segDist(d.a, d.b, [n.x, n.z]).toFixed(2)} m from the door line of ${d.id}`);
  }
});

test("no lane crosses the line between any door and its reading point (the player's approach is never walked through)", () => {
  for (const [a, b] of crowd.graph.edges) {
    const A = nodes.get(a), B = nodes.get(b);
    if (!LANE.includes(A.k) || !LANE.includes(B.k)) continue;
    for (const d of doorLines) assert.ok(!cross([A.x, A.z], [B.x, B.z], d.a, d.b), `lane ${a}-${b} crosses the door line of ${d.id}`);
  }
});

test("body-width clearance: no dwell spot or standing figure is pressed into a wall or inside a porch post (>= 0.65 m of any wall, porch post, barrel or crate)", () => {
  const spots = crowd.graph.nodes.filter((n) => DWELL.includes(n.k) || n.k === "deck").map((n) => [n.id, n.x, n.z]).concat(crowd.figures.filter((f) => f.post).map((f) => [f.id, f.post[0], f.post[1]]));
  assert.ok(spots.length > 40);
  for (const [id, x, z] of spots) for (const o of obstacles) {
    if (o.type === "folk" || o.type === "fence" || o.type === "host") continue; // hosts have their own 1.5 m rule
    const need = 0.65;
    assert.ok(distanceToCollider(o, x, z) >= need - 1e-6, `${id} is ${distanceToCollider(o, x, z).toFixed(2)} m from ${o.id} (${o.type})`);
  }
  const church = obstacles.find((o) => o.id === "build-8"), cornerPosts = obstacles.filter((o) => o.id.startsWith("post:cornerstone"));
  assert.ok(church && cornerPosts.length === 4);
  for (const [id, x, z] of spots) { assert.ok(distanceToCollider(church, x, z) >= 0.65, id + " vs the church"); for (const q of cornerPosts) assert.ok(distanceToCollider(q, x, z) >= 0.65, id + " vs " + q.id); }
});

test("hosts keep 1.5 m between their centre and every node and edge", () => {
  for (const [a, b] of crowd.graph.edges) for (const [x, z] of edgeSamples(nodes.get(a), nodes.get(b))) for (const h of hosts) assert.ok(Math.hypot(x - h.x, z - h.z) >= 1.5, `${a}-${b} is ${Math.hypot(x - h.x, z - h.z).toFixed(2)} m from ${h.id}`);
});

test("boardwalks() are the decks buildings.js draws: 1.0..9 m face, 2.8 m deep, y 0.19, none for the church or the gate", () => {
  const b = L.boardwalks(), west = b.find((d) => d.id === "build-1");
  assert.equal(b.length, 9);
  assert.ok(!b.some((d) => d.id === "build-8" || d.id === "gate"));
  assert.ok(Math.abs(west.x0 + 9) < 1e-9 && Math.abs(west.x1 + 6.2) < 1e-9 && Math.abs(west.z0 - 64.2) < 1e-9 && Math.abs(west.z1 - 75.8) < 1e-9 && west.y === 0.19);
});

test("crowd build time stays under 40 ms (loose node guard, K21)", () => {
  const list = crowd.figures.filter((f) => f.kind === "folk").map((f, idx) => ({ idx, look: f.look }));
  buildCrowdGeometry(list.slice(0, 2)); // warm the module
  let best = Infinity;
  for (let k = 0; k < 4; k++) { const t0 = performance.now(); const g = buildCrowdGeometry(list); best = Math.min(best, performance.now() - t0); assert.ok(g.getAttribute("aFig")); }
  assert.ok(best < 40, "best of 4 builds " + best.toFixed(1) + " ms"); // best-of, so a busy machine does not fail it
});

import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = new URL("../../", import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), "crowd-validate-"));
function validate(mutate, name) {
  const t = structuredClone(town); mutate(t);
  const f = join(tmp, name + ".json"); writeFileSync(f, JSON.stringify(t));
  const r = spawnSync("python3", ["-I", root + "tools/validate_town.py", f], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}

test("validator: the real data passes; an edge through a trough, a non-park look, a short tier, a post at a door, a lane over a door line and a cut graph each fail", () => {
  assert.equal(validate(() => {}, "ok").code, 0);
  const node = (t, id) => t.crowd.graph.nodes.find((n) => n.id === id);
  const bad = {
    "edge through the trough": [(t) => { node(t, "w-trough").p = [-7.2, 62.2]; }, /passes within 0\.75 m of trough/],
    "non-park look": [(t) => { t.crowd.figures[0].look = "ford-1"; }, /non-park id/],
    "short low tier": [(t) => { t.crowd.figures[3].tiers = ["high"]; }, /6 \/ 12 \/ 18/],
    "post at a door": [(t) => { t.crowd.figures.at(-1).post = [8.45, 35, -90, "lean"]; }, /within 1\.2 m of the door line/],
    "lane over a door line": [(t) => { t.crowd.graph.edges.push(["build-1-a-v", "build-1-b-v"]); node(t, "build-1-a-v").k = "lane"; node(t, "build-1-b-v").k = "lane"; }, /crosses the door line/],
    "cut graph": [(t) => { t.crowd.graph.edges = t.crowd.graph.edges.filter((e) => !(e.includes("gate-in") && e.includes("gate-out"))); }, /not connected/],
  };
  for (const [name, [fn, re]] of Object.entries(bad)) { const r = validate(fn, name.replace(/\W/g, "_")); assert.equal(r.code, 1, name + ": " + r.out); assert.match(r.out, re, name); }
});
