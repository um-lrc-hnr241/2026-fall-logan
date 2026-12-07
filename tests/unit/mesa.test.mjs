// The Mesa (Delos's lab): seated on the ground, the glass entrance is open, the four areas are reachable from outside, eleven standing spots.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildMesa, MESA } from "../../js/world/landmarks/mesa.js";
import { WALLS, FURNITURE, toWorld, mesaRects } from "../../js/world/landmarks/mesa-plan.js";
import { pieceTris } from "../../js/world/landmarks/parts.js";
import { allSolids } from "../../js/world/solids.js";
import { heightAt } from "../../js/world/height.js";
import { createCollision } from "../../js/controls/collide.js";
import { createColliderRegister } from "../../js/world/chunks.js";
import { PLAYER_RADIUS } from "../../js/world/layout.js";
import { reachNear } from "./solids.test.mjs";

const data = JSON.parse(readFileSync(new URL("../../data/landmarks.json", import.meta.url), "utf8"));
const item = data.items.find((i) => i.id === "mesa");
const SPOTS = item.spots, pcs = buildMesa();
const reg = createColliderRegister(32);
for (const s of allSolids()) reg.add(s.id, s);
const land = createCollision([], { x0: -1e4, z0: -1e4, x1: 1e4, z1: 1e4 }, { register: () => reg });
const blocked = (x, z) => land.blocked(x, z, PLAYER_RADIUS, 0);

test("mesa: sits in open ground inside r 880, clear of the track and the river", () => {
  assert.ok(Math.hypot(MESA.x, MESA.z - 23) < 880);
  assert.ok(Math.hypot(MESA.x + 250, MESA.z + 150) <= 40.5, "moved at most 40 m from (-250,-150)");
});

test("mesa: wall and pier bases sit on heightAt within 0.15 m; nothing floats or sinks", () => {
  let n = 0;
  for (const p of pcs) {
    if (!p.foot.length) continue;
    for (const [fx, fz] of p.foot) {
      let lo = Infinity;
      for (const g of p.geos) { const pos = g.getAttribute("position"); for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i) - fx, pos.getZ(i) - fz) < 0.45) lo = Math.min(lo, pos.getY(i)); }
      assert.ok(Math.abs(lo - heightAt(fx, fz)) <= 0.15, `${p.name}: base ${lo.toFixed(2)} vs ground ${heightAt(fx, fz).toFixed(2)}`);
      n++;
    }
  }
  assert.ok(n >= 30, "checked " + n + " base points");
  const floor = pcs.find((p) => p.name === "floor");
  for (const g of floor.geos) { const pos = g.getAttribute("position"); for (let i = 0; i < pos.count; i++) assert.ok(Math.abs(pos.getY(i) - heightAt(pos.getX(i), pos.getZ(i)) - 0.06) < 1e-3, "floor follows the ground"); }
  { const cols = new Set(); for (const g of floor.geos) { const c = g.getAttribute("color"); cols.add([c.getX(0), c.getY(0), c.getZ(0)].map((v) => v.toFixed(3)).join()); } assert.ok(cols.size >= 8, "floor has tile shades, not one flat tone"); }
});

test("mesa: modest triangle count, and glow pieces exist (sign, glass, screens)", () => {
  assert.ok(pieceTris(pcs) < 4200, "tris " + pieceTris(pcs)); // 1616 before the round 2 dressing, 4092 after (+2476)
  const glow = pcs.filter((p) => p.glow).map((p) => p.name);
  for (const k of ["sign-letters", "ceiling-lights", "screens-glow", "map-lit"]) assert.ok(glow.includes(k), k);
});

test("mesa: walls are solid, the glass entrance and the office door are open", () => {
  const [ex, ez] = toWorld(0, 10.8);
  for (const du of [-3.4, 0, 3.4]) assert.ok(!blocked(ex + du, ez), "entrance open at " + du);
  assert.ok(blocked(...toWorld(-9.5, 10.8)) && blocked(...toWorld(9.5, 10.8)), "south wall solid either side");
  assert.ok(blocked(...toWorld(0, -10.8)) && blocked(...toWorld(14.8, 0)) && blocked(...toWorld(-14.8, 0)), "other outer walls solid");
  assert.ok(!blocked(...toWorld(-8.5, -2)), "office door open");
  assert.ok(blocked(...toWorld(-12, -2)) && blocked(...toWorld(-5, -6)), "office walls solid");
  for (const r of mesaRects()) assert.ok(allSolids().some((s) => s.id === r.id), r.id + " is a solid");
});

test("mesa: the four areas can be reached from outside through the entrance", () => {
  const out = toWorld(0, 20);
  assert.ok(reachNear(out[0], out[1], 3), "the apron outside is reachable");
  for (const id of ["ford", "arnold", "bernard", "elsie", "felix", "sylvester", "theresa", "hale", "stubbs", "jamesdelos", "juliet"]) {
    const s = SPOTS.find((q) => q.id === id);
    assert.ok(reachNear(s.pos[0], s.pos[1], 2.1), id + " reachable from outside");
  }
  assert.ok(!reachNear(...toWorld(-9.5, 4.5), 0.7) && !reachNear(...toWorld(-14.9, 0), 0.5), "the fill respects furniture and walls");
  for (const [u, v] of [[-10, -6.5], [8, -5], [-9.5, 6], [10, 5.5]]) { const [x, z] = toWorld(u, v); assert.ok(reachNear(x, z, 3), `area near ${u},${v}`); }
});

test("mesa: eleven spots, walkable, at least 1.2 m apart, not in a doorway", () => {
  assert.equal(SPOTS.length, 11);
  assert.deepEqual(SPOTS.map((s) => s.id).sort(), ["arnold", "bernard", "elsie", "felix", "ford", "hale", "jamesdelos", "juliet", "stubbs", "sylvester", "theresa"]);
  for (const s of SPOTS) {
    assert.ok(!blocked(s.pos[0], s.pos[1]), s.id + " is walkable");
    assert.ok(Number.isFinite(s.facing) && Math.abs(s.facing) <= Math.PI + 1e-3, s.id + " facing");
    const [u, v] = [s.pos[0] - MESA.x, s.pos[1] - MESA.z];
    assert.ok(!(Math.abs(u) < MESA.door + 0.8 && v > 9), s.id + " blocks the entrance");
    assert.ok(!(u > -10.2 && u < -6.8 && Math.abs(v + 2) < 1.2), s.id + " blocks the office door");
  }
  for (let i = 0; i < SPOTS.length; i++) for (let j = i + 1; j < SPOTS.length; j++) assert.ok(Math.hypot(SPOTS[i].pos[0] - SPOTS[j].pos[0], SPOTS[i].pos[1] - SPOTS[j].pos[1]) >= 1.2, `${SPOTS[i].id}/${SPOTS[j].id} too close`);
    assert.ok(FURNITURE.length && WALLS.length);
});

test("mesa: the card is a draft in plain words", () => {
  assert.ok(item && item.draft && item.card.draft);
  const t = item.card.title + " " + item.card.body;
  assert.ok(!/\bexam/i.test(t) && !/[—–]/.test(t));
  assert.ok(/it's|don't|can't/.test(t) || /'/.test(t), "contractions");
  assert.ok(item.pos[1] > MESA.z + 10 && Math.abs(item.pos[0] - MESA.x) < 2, "card sits at the entrance");
});

import { FLOOR } from "../../js/world/landmarks/mesa.js";
test("mesa interior floor is not blown out against the night", () => {
  const lum = (h) => (0.2126 * ((h >> 16) & 255) + 0.7152 * ((h >> 8) & 255) + 0.0722 * (h & 255)) / 255;
  for (const [zone, hex] of Object.entries(FLOOR)) assert.ok(lum(hex) * 1.12 < 0.45, `${zone} floor light tile too bright`);
});
