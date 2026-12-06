// tools/gen-crowd-graph.mjs (BUG-4): writes the "crowd" section of data/town.json: the walk graph the townsfolk steer along, the
// figures (speeds, pairs, standing posts) and anchors. Run: node tools/gen-crowd-graph.mjs [--check]
// Geometry comes from js/world/layout.js, so lanes and spots are derived from the same decks, posts and clutter the game draws.
// Lanes run on the street edge (x = +/-5.4), not on the boardwalks: a boardwalk lane crosses every door-to-reading-point line
// 2.5 m out. Deck spots (visit, lean) sit 2.0 and 3.2 m to the side of each door and are reached through the gaps between posts.
import fs from "node:fs";
import { createLayout, porchPosts, frontageClutter, distanceToCollider } from "../js/world/layout.js";

const file = new URL("../data/town.json", import.meta.url);
const text = fs.readFileSync(file, "utf8");
const town = JSON.parse(text);
const L = createLayout(town);
const places = L.places();
const LANE = 5.4, RING_W = -8.8, RING_E = 9.2;
const nodes = [], edges = [], byId = new Map();
const r2 = (v) => Math.round(v * 100) / 100;
function node(id, x, z, k, extra = {}) { if (byId.has(id)) return id; const n = { id, p: [r2(x), r2(z)], k, ...extra }; nodes.push(n); byId.set(id, n); return id; }
const edge = (a, b) => edges.push([a, b]);
const deg = (rad) => Math.round((rad * 180) / Math.PI * 10) / 10;

// ---- street lanes (x = +/-5.4), merged attach points ----
const lanes = { W: [], E: [] }; // [{z, id}]
const laneX = { W: -LANE, E: LANE };
function laneAt(side, z, k = "lane") {
  const hit = lanes[side].find((n) => Math.abs(n.z - z) < 1.0);
  if (hit) return hit.id;
  const id = `${side.toLowerCase()}-lane-${Math.round(z * 10)}`;
  node(id, laneX[side], z, k);
  lanes[side].push({ z, id });
  return id;
}
const CROSS = [72.5, 59.5, 46.5, 33.5, 20.5];
for (const z of CROSS) { const a = laneAt("W", z, "cross"), b = laneAt("E", z, "cross"); edge(a, b); }
const top = { W: laneAt("W", 13), E: laneAt("E", 13) };
const gateW = laneAt("W", 80), gateE = laneAt("E", 80);

// ---- gate ----
node("gate-in", 0, 86.5, "lane"); node("gate-out", 0, 92.5, "exit");
edge(gateW, "gate-in"); edge(gateE, "gate-in"); edge("gate-in", "gate-out");

// ---- alleys ----
{ const a = laneAt("W", 46.5, "cross"); node("w-alley-mid", -14, 46.5, "lane"); node("w-alley-end", -30, 46.5, "exit"); edge(a, "w-alley-mid"); edge("w-alley-mid", "w-alley-end"); }
{ const a = laneAt("E", 57.5); node("e-alley-mid", 14, 57.5, "lane"); node("e-alley-end", 30, 57.5, "exit"); edge(a, "e-alley-mid"); edge("e-alley-mid", "e-alley-end"); }

// ---- troughs (a spot in the alley mouth beside each) ----
{ const a = laneAt("W", 63.55); node("w-trough", -7.2, 63.55, "open", { look: [-7.2, 62], s: [5, 12], act: ["idle"] }); edge(a, "w-trough"); }
{ const a = laneAt("E", 41.45); node("e-trough", 7.2, 41.45, "open", { look: [7.2, 43], s: [5, 12], act: ["idle"] }); edge(a, "e-trough"); }

// ---- plaza round the church (3 m off the walls) ----
const ring = { W: [], E: [] };
const ringNode = (side, z, k = "lane", extra = {}) => {
  const hit = ring[side].find((n) => Math.abs(n.z - z) < 1.0);
  if (hit) return hit.id;
  const id = `ring-${side.toLowerCase()}-${Math.round(z * 10)}`;
  node(id, side === "W" ? RING_W : RING_E, z, k, extra); ring[side].push({ z, id });
  return id;
};
ringNode("W", 13); ringNode("E", 13);
edge(top.W, "ring-w-130"); edge(top.E, "ring-e-130");
ringNode("W", 8, "open", { look: [-11, 8], s: [6, 14], act: ["idle"] });
ringNode("W", -13); ringNode("E", -13);
ringNode("E", -3, "open", { face: -90, s: [6, 16], act: ["idle"] });
ringNode("W", -8, "open", { face: 90, s: [6, 16], act: ["idle"] });
node("ring-back", 0, -13, "open", { face: 0, s: [6, 16], act: ["idle"] });
node("steps-e", 2.6, 12.7, "open", { look: [0, 10], s: [5, 12], act: ["idle"] });
edge(top.E, "steps-e");

// ---- building decks ----
const toWorld = (p, lx, lz) => [p.x + lx * Math.cos(p.rot) + lz * Math.sin(p.rot), p.z - lx * Math.sin(p.rot) + lz * Math.cos(p.rot)];
const POST_SIDE = { "build-4": 1, "build-5": 1, cornerstone: -1 }; // standing figures own this side of the deck (no spots there)
const OBS = L.crowdObstacles().filter((o) => o.type !== "fence");
const clearAt = (x, z, min = 0.75) => OBS.every((o) => distanceToCollider(o, x, z) >= min);
const clearSeg = (a, b, min = 0.75) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2); for (let i = 0; i <= n; i++) if (!clearAt(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, min)) return false; return true; };
const deckBuildings = places.filter((p) => p.kind === "building" && p.variant !== "church" && p.variant !== "arch");
for (const p of deckBuildings) {
  const west = p.x < 0, plaza = Math.abs(p.x) > 16; // build-7 hangs off the plaza ring
  const door = toWorld(p, 0, p.d / 2);
  for (const s of [-1, 1]) {
    if (POST_SIDE[p.id] === s) continue;
    const tag = `${p.id}${s < 0 ? "-a" : "-b"}`;
    const lx = [3.66, 3.3, 4.0, 4.4, 3.0, 2.7].find((v) => { const w = toWorld(p, s * v, p.d / 2 + 2.6), Vv = toWorld(p, s * 2.0, p.d / 2 + 1.0); return clearAt(w[0], w[1]) && clearSeg(w, Vv); });
    if (lx === undefined) { console.warn("no clear entrance for", tag); continue; }
    const E = toWorld(p, s * lx, p.d / 2 + 2.6), V = toWorld(p, s * 2.0, p.d / 2 + 1.0), Ln = toWorld(p, s * 3.2, p.d / 2 + 0.7);
    if (!clearAt(V[0], V[1]) || !OBS.every((o) => distanceToCollider(o, Ln[0], Ln[1]) >= 0.65)) { console.warn("deck spots blocked for", tag); continue; }
    node(`${tag}-e`, E[0], E[1], "deck");
    node(`${tag}-v`, V[0], V[1], "visit", { look: [r2(door[0]), r2(door[1])], door: p.id, s: [4, 12], act: ["idle"] });
    node(`${tag}-l`, Ln[0], Ln[1], "lean", { face: deg(p.rot), door: p.id, s: [6, 16], act: ["lean"] });
    const attach = plaza ? ringNode("W", E[1]) : laneAt(west ? "W" : "E", E[1]);
    edge(attach, `${tag}-e`); edge(`${tag}-e`, `${tag}-v`); edge(`${tag}-v`, `${tag}-l`);
  }
}
// lane edges: consecutive nodes along each lane and the ring
for (const side of ["W", "E"]) { const l = lanes[side].slice().sort((a, b) => a.z - b.z); for (let i = 0; i + 1 < l.length; i++) edge(l[i].id, l[i + 1].id); }
for (const side of ["W", "E"]) { const l = ring[side].slice().sort((a, b) => a.z - b.z); for (let i = 0; i + 1 < l.length; i++) edge(l[i].id, l[i + 1].id); }
edge("ring-w--130", "ring-back"); edge("ring-back", "ring-e--130");

// ---- figures ----
const old = town.crowd.figures;
// Show characters among the townsfolk: nametag text "Name \u00b7 S1E#" (town.json carries it as the figure's name; the look is FOLK_SHOW_LOOK in
// js/world/crowd-looks-folk.js). folk-13, -15, -16 (the sweeper) and -18 stay generic.
const FOLK_SHOW_NAME = Object.freeze({
  "folk-01": "Mariposa Bartender \u00b7 S1E1", "folk-02": "Maurice \u00b7 S1E3", "folk-03": "Kissy \u00b7 S1E1", "folk-04": "Walter \u00b7 S1E1", "folk-05": "Cookie \u00b7 S1E3",
  "folk-06": "Marti \u00b7 S1E1", "folk-07": "Deputy Foss \u00b7 S1E1", "folk-08": "Samuel \"Walrus\" \u00b7 S1E1", "folk-09": "Tenderloin \u00b7 S1E1", "folk-10": "Deputy Roe \u00b7 S1E4",
  "folk-11": "Craig \u00b7 S1E1", "folk-12": "Horace Calhoun \u00b7 S1E3", "folk-14": "Holden \u00b7 S1E3", "folk-17": "Sheriff Reed \u00b7 S1E4",
});

const SPEED = [1.12, 1.38, 1.25, 1.5, 1.18, 1.44, 1.3, 1.1, 1.36, 1.22, 1.48, 1.15, 1.4, 1.27, 1.33];
const WITH = { "folk-05": "folk-02", "folk-10": "folk-07", "folk-14": "folk-12" };
// standing figures: the free side of a deck, out of the barrels, facing the street
const postAt = (id, lx, depth) => { const p = places.find((q) => q.id === id), w = toWorld(p, lx, p.d / 2 + depth); return [r2(w[0]), r2(w[1]), deg(p.rot)]; };
const POSTS = { "folk-16": [...postAt("build-4", 3.0, 1.0), "sweep"], "folk-17": [...postAt("build-5", 3.2, 0.7), "lean"], "folk-18": [...postAt("cornerstone", -3.2, 0.7), "lean"] };
const figures = old.map((f, i) => {
  const o = { id: f.id, kind: "folk", look: f.look, tiers: f.tiers };
  if (FOLK_SHOW_NAME[f.id]) o.name = FOLK_SHOW_NAME[f.id]; // show characters: name + episode (the look comes from FOLK_SHOW_LOOK)
  if (POSTS[f.id]) o.post = POSTS[f.id]; else { o.speed = SPEED[i]; if (WITH[f.id]) o.with = WITH[f.id]; }
  o.react = f.react;
  return o;
});

const J = (v) => JSON.stringify(v);
const lines = [];
lines.push(' "crowd": {');
lines.push('  "graph": {');
lines.push('   "nodes": [');
nodes.forEach((n, i) => lines.push("    " + J(n) + (i < nodes.length - 1 ? "," : "")));
lines.push("   ],");
lines.push('   "edges": [');
const es = edges.map((e) => J(e));
for (let i = 0; i < es.length; i += 6) lines.push("    " + es.slice(i, i + 6).join(",") + (i + 6 < es.length ? "," : ""));
lines.push("   ]");
lines.push("  },");
lines.push('  "figures": [');
figures.forEach((f, i) => lines.push("   " + J(f) + (i < figures.length - 1 ? "," : "")));
lines.push("  ],");
lines.push('  "anchors": ' + J(town.crowd.anchors));
lines.push(" }");
lines.push("}");
const head = text.slice(0, text.indexOf(' "crowd": {'));
if (process.argv.includes("--check")) { console.log(nodes.length, "nodes", edges.length, "edges"); process.exit(0); }
fs.writeFileSync(file, head + lines.join("\n") + "\n");
console.log(`wrote crowd: ${nodes.length} nodes, ${edges.length} edges, ${figures.length} figures`);
