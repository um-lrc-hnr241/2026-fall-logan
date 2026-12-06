// (reach-test helper copied from solids.test.mjs, P3-17 wave 2)
// P3-13a: the big land objects are solid, and the world is still reachable. Flood fill at 2 m cells from the town spawn using the
// real collision (town colliders + the solids in the chunk collider register) and the real terrain.walkable.
// SOLIDS=off runs the same test with no solids (the state of main before P3-13a): the "inside a butte" check then fails.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout, PLAYER_RADIUS } from "../../js/world/layout.js";
import { createCollision } from "../../js/controls/collide.js";
import { createColliderRegister } from "../../js/world/chunks.js";
import { allSolids } from "../../js/world/solids.js";
import { ORIGIN, LIMITS, trackPath, distToPolyline } from "../../js/world/biome-data.js";
import { heightAt } from "../../js/world/height.js";
import { buildPariah, buildMudas, buildFort, buildEndline, buildGhost, buildWatcherFigure, FIGURE_PARTS, WATCHER_COLOR } from "../../js/world/landmarks/wave2.js";
import { GHOST, PARIAH, MUDAS, FORT, ENDLINE } from "../../js/world/landmarks/wave2-data.js";
import { pieceTris } from "../../js/world/landmarks/parts.js";
import { normalize } from "../../js/interact/landmarks.js";

const rd = (p) => JSON.parse(readFileSync(new URL("../../" + p, import.meta.url)));
const layout = createLayout(rd("data/town.json"));
const lms = rd("data/landmarks.json").items, train = rd("data/train.json"), stops = train.stops;
const SOLIDS = process.env.SOLIDS === "off" ? [] : allSolids();
const reg = createColliderRegister(32);
for (const s of SOLIDS) reg.add(s.id, s);
const area = layout.playerArea();
const withReg = (cols) => createCollision(cols, area, { register: () => reg });
const town = withReg(layout.allColliders()), land = withReg([]);
const TOWN_R = 165; // inside this radius use the town colliders and swept segments; outside only the solids and the terrain matter
const CELL = 2, N = Math.ceil(LIMITS.player / CELL) + 2, W = 2 * N + 1;
const cx = (i) => ORIGIN[0] + (i - N) * CELL, cz = (j) => ORIGIN[1] + (j - N) * CELL;
const at = (x, z) => [Math.round((x - ORIGIN[0]) / CELL) + N, Math.round((z - ORIGIN[1]) / CELL) + N];

const seen = new Uint8Array(W * W);
(function fill() {
  const sp = layout.spawn(), [si, sj] = at(sp.x, sp.z);
  const stack = [si * W + sj];
  seen[si * W + sj] = 1;
  while (stack.length) {
    const k = stack.pop(), i = (k / W) | 0, j = k % W, x = cx(i), z = cz(j);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= W || seen[ni * W + nj]) continue;
      const nx = cx(ni), nz = cz(nj), inTown = Math.hypot(nx - ORIGIN[0], nz - ORIGIN[1]) < TOWN_R;
      const ok = inTown ? town.segmentClear({ x, z }, { x: nx, z: nz }, PLAYER_RADIUS, 0) : !land.blocked(nx, nz, PLAYER_RADIUS, 0) && !land.blocked((x + nx) / 2, (z + nz) / 2, PLAYER_RADIUS, 0);
      if (ok) { seen[ni * W + nj] = 1; stack.push(ni * W + nj); }
    }
  }
})();
const reached = (i, j) => i >= 0 && j >= 0 && i < W && j < W && seen[i * W + j] === 1;
const reachNear = (x, z, r) => {
  const [i, j] = at(x, z), k = Math.ceil(r / CELL) + 1;
  for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) if (reached(i + a, j + b) && Math.hypot(cx(i + a) - x, cz(j + b) - z) <= r) return true;
  return false;
};


const PLACES = [["pariah", buildPariah, PARIAH], ["las-mudas", buildMudas, MUDAS], ["fort-forlorn-hope", buildFort, FORT], ["end-of-the-line", buildEndline, ENDLINE], ["ghost-nation", buildGhost, { ...GHOST, budget: 700 }]];
const bad = /\b(exams?|ford|bernard|delos|arnold|elsie)\b|delve|tapestry|—/i;

test("all five wave-2 places have a card and a builder, and sit near their place", () => {
  for (const [id, build, meta] of PLACES) {
    const e = lms.find((i) => i.id === id);
    assert.ok(e && !e.test, id + " in landmarks.json");
    const n = normalize(e);
    assert.ok(n && n.card.title && n.card.body);
    assert.equal(e.draft, true); assert.equal(e.card.draft, true);
    assert.deepEqual(e.actions, [{ type: "card" }]);
    const sentences = e.card.body.split(/(?<=[.!?])\s+/).filter(Boolean);
    assert.ok(sentences.length >= 2 && sentences.length <= 3, id + ": " + sentences.length + " sentences");
    assert.ok(!bad.test(`${e.id} ${e.label} ${e.card.title} ${e.card.body}`), id + ": forbidden word");
    assert.ok(Math.hypot(n.x - meta.x, n.z - meta.z) < 40, id + " card is near the place");
    assert.ok(build().length > 0);
  }
  assert.equal(lms.find((i) => i.id === "end-of-the-line").card.body, "The line runs on into the rock. No one here will say where it goes.");
});

test("each place stays within its triangle budget, has colour and no NaN", () => {
  for (const [id, build, meta] of PLACES) {
    const pcs = build(), n = pieceTris(pcs);
    assert.ok(n > 10 && n <= meta.budget, id + " has " + n + " tris");
    for (const p of pcs) for (const g of p.geos) for (const a of ["position", "normal", "color"]) { assert.ok(g.getAttribute(a), id + " lacks " + a); assert.ok(g.getAttribute(a).array.every(Number.isFinite)); }
  }
});

test("every model's base corners sit within 0.15 m of heightAt", () => {
  for (const [id, build] of PLACES) for (const p of build()) {
    const ground = Math.min(...p.foot.map(([x, z]) => heightAt(x, z)));
    assert.ok(Math.abs(p.y - ground) <= 0.1, `${id}/${p.name}: anchor ${p.y} vs ground ${ground}`);
    for (const [fx, fz] of p.foot.length === 5 ? p.foot.slice(1) : p.foot) {
      let lo = Infinity;
      for (const g of p.geos) { const pos = g.getAttribute("position"); for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i) - fx, pos.getZ(i) - fz) < 0.4) lo = Math.min(lo, pos.getY(i)); }
      assert.ok(Number.isFinite(lo), `${id}/${p.name}: no geometry at ${fx},${fz}`);
      assert.ok(Math.abs(lo - (heightAt(fx, fz) - (p.sunk ? 0.3 : 0))) <= 0.15, `${id}/${p.name}: base ${lo.toFixed(2)} vs ground ${heightAt(fx, fz).toFixed(2)}`);
    }
  }
});

test("watchers stand on the ground and face the camp; the figure is dark and flat", () => {
  assert.equal(GHOST.watchers.length, 3);
  for (const w of GHOST.watchers) assert.ok(Math.abs(w.y - heightAt(w.x, w.z)) <= 0.15);
  const parts = buildWatcherFigure(), col = new Set();
  let lo = Infinity;
  for (const g of parts) {
    const c = g.getAttribute("color"); for (let i = 0; i < c.count; i++) col.add([c.getX(i), c.getY(i), c.getZ(i)].map((v) => v.toFixed(3)).join());
    g.computeBoundingBox(); lo = Math.min(lo, g.boundingBox.min.y);
  }
  assert.equal(col.size, 1, "one flat colour");
  assert.ok(Math.abs(lo) < 0.01, "feet at the origin");
  assert.ok(WATCHER_COLOR < 0x101018, "dark");
});

test("Ghost Nation builder uses no face or feather parts and no speech strings", () => {
  assert.deepEqual([...FIGURE_PARTS], ["robe", "shoulders", "arm-l", "arm-r", "neck", "head", "staff"]);
  assert.equal(buildWatcherFigure().length, FIGURE_PARTS.length);
  const src = readFileSync(new URL("../../js/world/landmarks/wave2.js", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("export const WATCHER_COLOR"));
  assert.ok(!/face|eye|mouth|nose|feather|plume|headdress|paint|speech|speak|say|says|dialogue|"[^"]*\b(I|you)\b[^"]*"/i.test(fn.replace(/\/\/.*$/gm, "")), "no face, feather or speech words in the watcher code");
  const card = lms.find((i) => i.id === "ghost-nation").card.body;
  assert.ok(!/["“]/.test(card), "the plaque quotes nobody");
});

const TRACKS = [trackPath, ...train.legs.map((l) => l.pts)];
const clearOfTrack = (x, z, m) => TRACKS.every((t) => distToPolyline(t, x, z) >= m);
const clearOfHalt = (x, z, m) => stops.every((s) => Math.hypot(x - s.x, z - s.z) >= m && (!s.platform || x < s.platform.x[0] - m || x > s.platform.x[1] + m || z < s.platform.z[0] - m || z > s.platform.z[1] + m));

test("every place footprint is 8 m or more from the track, the train legs and every halt", () => {
  for (const [id, build] of PLACES) for (const p of build()) for (const [x, z] of p.foot) {
    assert.ok(clearOfTrack(x, z, 8), `${id}/${p.name} at ${x.toFixed(0)},${z.toFixed(0)} is near the track`);
    assert.ok(clearOfHalt(x, z, 8), `${id}/${p.name} is near a halt`);
  }
});

test("approach points are reachable from the gate and not inside a collider", () => {
  const ids = PLACES.map(([id]) => id);
  for (const id of ids) {
    const e = lms.find((m) => m.id === id);
    assert.ok(reachNear(e.pos[0], e.pos[1], 3), id + " approach point not reachable");
    assert.ok(!land.blocked(e.pos[0], e.pos[1], PLAYER_RADIUS, 0), id + " approach point is inside a solid");
    assert.ok(clearOfTrack(e.pos[0], e.pos[1], 8) && clearOfHalt(e.pos[0], e.pos[1], 8), id + " approach near track");
  }
  for (const w of GHOST.watchers) assert.ok(clearOfTrack(w.x, w.z, 8));
});

test("buildings and walls are solid; the fort gate and the village stay open", () => {
  const solid = (x, z) => land.blocked(x, z, PLAYER_RADIUS, 0);
  assert.ok(allSolids().some((s) => s.id === "solid:fort-barracks"));
  assert.ok(solid(FORT.x - 12, FORT.z) && solid(FORT.x + 12, FORT.z) && solid(FORT.x, FORT.z - 12), "fort walls");
  assert.ok(!solid(FORT.x, FORT.z + 12), "fort gate is open");
  assert.ok(solid(MUDAS.x, MUDAS.z), "well");
  for (let i = 0; i < 5; i++) assert.ok(allSolids().some((s) => s.id === "solid:mudas-house-" + i));
  assert.ok(solid(440, 266) && solid(420, 272), "Pariah shelter and hut");
  assert.ok(!solid(PARIAH.x, 250), "Pariah arch gap is open");
  for (const w of GHOST.watchers) assert.ok(solid(w.x, w.z), "watcher");
});

test("Fort Forlorn Hope is a log stockade: pointed vertical logs, each base 0.3 m under its own ground, gate, tower and a pennant", () => {
  const pcs = buildFort(), names = pcs.map((p) => p.name);
  for (const n of ["wall-n", "wall-e", "wall-w", "wall-s1", "wall-s2", "gate", "tower", "barracks", "pennant"]) assert.ok(names.includes(n), n);
  const walls = pcs.filter((p) => p.name.startsWith("wall-"));
  assert.ok(walls.every((p) => p.sunk) && walls.reduce((n, p) => n + p.foot.length, 0) >= 120, "logs, not slabs");
  for (const p of walls) for (const [fx, fz] of p.foot) {
    let lo = Infinity, hi = -Infinity;
    for (const g of p.geos) { const pos = g.getAttribute("position"); for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i) - fx, pos.getZ(i) - fz) < 0.31) { lo = Math.min(lo, pos.getY(i)); hi = Math.max(hi, pos.getY(i)); } }
    assert.ok(Math.abs(lo - (heightAt(fx, fz) - 0.3)) < 0.12, `${p.name} log base ${lo.toFixed(2)} vs ground ${heightAt(fx, fz).toFixed(2)}`);
    assert.ok(hi - lo > 3.5, "a tall log with a point");
  }
  const pen = pcs.find((p) => p.name === "pennant"); pen.geos[1].computeBoundingBox();
  assert.ok(pen.geos[1].boundingBox.max.y - heightAt(FORT.x - 6, FORT.z + 6) > 7, "the pennant flies above the wall");
});
