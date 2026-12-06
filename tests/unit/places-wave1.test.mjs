// P3-15a: the first three named places (Escalante, Maze hill extras, cemetery): triangle budgets, seating on heightAt,
// card entries and the forbidden-word check. Pure node: builds the geometry, no renderer.
import test from "node:test";
import * as THREE from "three";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildEscalante, ESCALANTE } from "../../js/world/landmarks/escalante.js";
import { buildMazeHill, MAZE_HILL } from "../../js/world/landmarks/maze-hill.js";
import { buildCemetery, CEMETERY } from "../../js/world/landmarks/cemetery.js";
import { pieceTris } from "../../js/world/landmarks/parts.js";
import { heightAt } from "../../js/world/height.js";
import { groundColorAt } from "../../js/world/chunks.js";
import { normalize } from "../../js/interact/landmarks.js";

const data = JSON.parse(readFileSync(new URL("../../data/landmarks.json", import.meta.url), "utf8"));
const PLACES = [["escalante", buildEscalante, ESCALANTE], ["maze-hill", buildMazeHill, MAZE_HILL], ["cemetery", buildCemetery, CEMETERY]];

for (const [id, build, meta] of PLACES) {
  const pcs = build();
  test(`${id}: triangles within R4's figure (${meta.budget})`, () => {
    const n = pieceTris(pcs);
    assert.ok(n > 20 && n <= meta.budget, `${id} has ${n} tris`);
  });
  test(`${id}: every piece sits on heightAt (within 0.1 m; the buried steeple is meant to be sunk)`, () => {
    for (const p of pcs) {
      const ground = Math.min(...p.foot.map(([x, z]) => heightAt(x, z)));
      let minY = Infinity;
      for (const g of p.geos) { g.computeBoundingBox(); minY = Math.min(minY, g.boundingBox.min.y); }
      assert.ok(Math.abs(p.y - ground) <= 0.1, `${p.name}: anchor ${p.y} vs ground ${ground}`);
      if (p.sunk) { assert.ok(minY < ground - 3, `${p.name} should be sunk`); continue; }
      // the lowest vertex may dip under the ground (footings on a slope, bottoms of posts) but never hover
      assert.ok(minY <= ground + 0.1, `${p.name} floats: min y ${minY} vs ground ${ground}`);
      assert.ok(minY >= ground - 1.6, `${p.name} sinks: min y ${minY} vs ground ${ground}`);
    }
  });
}

test("every model's base corners sit within 0.15 m of heightAt (walls follow the ground, nothing floats or is buried deeper)", () => {
  for (const [id, build] of PLACES) for (const p of build()) {
    if (p.sunk) continue;
    for (const [fx, fz] of p.foot.length === 5 ? p.foot.slice(1) : p.foot) { // footprints list the centre first: the open bottom has no vertex there
      let lo = Infinity;
      for (const g of p.geos) {
        const pos = g.getAttribute("position");
        for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i) - fx, pos.getZ(i) - fz) < 0.4) lo = Math.min(lo, pos.getY(i));
      }
      assert.ok(Number.isFinite(lo), `${id}/${p.name}: no geometry at base point ${fx},${fz}`);
      assert.ok(Math.abs(lo - heightAt(fx, fz)) <= 0.15, `${id}/${p.name}: base ${lo.toFixed(2)} vs ground ${heightAt(fx, fz).toFixed(2)} at ${fx.toFixed(1)},${fz.toFixed(1)}`);
    }
  }
});

test("Escalante's mound uses the chunk ground colour for night and day", () => {
  const m = buildEscalante().find((p) => p.name === "buried-steeple").geos[0], [x, z] = ESCALANTE.steeple;
  const rgb = (a) => [a.getX(0), a.getY(0), a.getZ(0)], hexOf = (c) => new THREE.Color().setRGB(...c).getHex();
  assert.equal(hexOf(rgb(m.getAttribute("color"))), groundColorAt(x, z, "night"));
  assert.equal(hexOf(rgb(m.getAttribute("colorDay"))), groundColorAt(x, z, "day"));
});

test("meshes carry colour and normals, no NaN", () => {
  for (const [id, build] of PLACES) for (const p of build()) for (const g of p.geos) {
    for (const a of ["position", "normal", "color"]) {
      assert.ok(g.getAttribute(a), `${id}/${p.name} lacks ${a}`);
      assert.ok(g.getAttribute(a).array.every(Number.isFinite), `${id}/${p.name} ${a} NaN`);
    }
  }
});

test("no stairs or lab under the church", () => {
  const names = buildEscalante().map((p) => p.name);
  assert.ok(!names.some((n) => /stair|lab|cellar|basement/i.test(n)));
});

test("card entries are valid draft cards for the three places", () => {
  const bad = /\b(exams?|ford|bernard|delos|arnold|elsie)\b|delve|tapestry|—/i;
  for (const [id, , meta] of PLACES) {
    const e = data.items.find((i) => i.id === id);
    assert.ok(e, `${id} missing in landmarks.json`);
    assert.ok(!e.test, `${id} is a test entry`);
    const n = normalize(e);
    assert.ok(n && n.card && n.card.title && n.card.body, `${id} normalizes with a card`);
    assert.equal(e.draft, true); assert.equal(e.card.draft, true);
    assert.deepEqual(e.actions, [{ type: "card" }]);
    const sentences = e.card.body.split(/(?<=[.!?])\s+/).filter(Boolean);
    assert.ok(sentences.length >= 2 && sentences.length <= 3, `${id}: ${sentences.length} sentences`);
    assert.ok(!bad.test(`${e.id} ${e.label} ${e.card.title} ${e.card.body}`), `${id}: forbidden word`);
    assert.ok(Math.hypot(n.x - meta.x, n.z - meta.z) < 60, `${id} card is near the place`);
  }
});
