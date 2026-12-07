// scene-props: every landmark and train halt shows a small set piece from a real S1/S2 scene, and its card names the scene with an episode tag.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { heightAt } from "../../js/world/height.js";
import { buildScenes, SCENE_BUDGET, SCENE_CAPS, buildHaltScene, MAZE_SCENE } from "../../js/world/landmarks/scenes.js";
import { HALT_CARDS, layoutHalts } from "../../js/train/halts.js";
import { createRoute } from "../../js/train/route.js";
import { tris } from "../../js/world/landmarks/parts.js";

const rd = (p) => JSON.parse(readFileSync(new URL("../../" + p, import.meta.url)));
const TAG = /S[12]E\d+/;
const IDS = ["dry-well", "rail-bench", "escalante", "maze-hill", "cemetery", "pariah", "las-mudas", "fort-forlorn-hope", "end-of-the-line", "ghost-nation"];
const route = createRoute(rd("data/train.json"));
const halts = layoutHalts(route, () => true, []).filter((h) => h.id !== "sweetwater");

function checkBases(id, p) {
  const ground = Math.min(...p.foot.map(([x, z]) => heightAt(x, z)));
  assert.ok(Math.abs(p.y - ground) <= 0.15, `${id}: anchor ${p.y} vs ground ${ground}`);
  for (const [fx, fz] of p.foot) {
    let lo = Infinity;
    for (const g of p.geos) { const pos = g.getAttribute("position"); for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i) - fx, pos.getZ(i) - fz) < 0.4) lo = Math.min(lo, pos.getY(i)); }
    assert.ok(Number.isFinite(lo), `${id}: no geometry at ${fx},${fz}`);
    assert.ok(Math.abs(lo - heightAt(fx, fz)) <= 0.15, `${id}: base ${lo.toFixed(2)} vs ground ${heightAt(fx, fz).toFixed(2)} at ${fx.toFixed(1)},${fz.toFixed(1)}`);
  }
}

test("each of the 10 landmarks has a named scene prop group on the ground, within budget, with an episode-tagged card", () => {
  const items = rd("data/landmarks.json").items, scenes = buildScenes();
  assert.deepEqual(scenes.map((s) => s.id), IDS);
  for (const { id, piece } of scenes) {
    assert.equal(piece.name, "scene-" + id);
    const n = piece.geos.reduce((m, g) => m + tris(g), 0);
    assert.ok(n > 20 && n <= (SCENE_CAPS[id] || SCENE_BUDGET * 3), `${id} has ${n} tris`);
    for (const g of piece.geos) for (const v of g.getAttribute("position").array) assert.ok(Number.isFinite(v));
    checkBases(id, piece);
    const it = items.find((i) => i.id === id);
    assert.ok(it, id + " exists in landmarks.json");
    assert.match(it.card.title + " " + it.card.body, TAG, id + " card names an episode");
  }
});

test("each of the 5 halts besides Sweetwater has a scene prop group on the ground and a tagged sign", () => {
  assert.deepEqual(halts.map((h) => h.id).sort(), ["endline", "escalante", "forlorn", "mudas", "pariah"]);
  for (const hl of halts) {
    const p = buildHaltScene(hl);
    assert.ok(p && p.name === "scene-halt-" + hl.id, hl.id);
    assert.ok(p.geos.reduce((m, g) => m + tris(g), 0) >= 20);
    checkBases("halt-" + hl.id, p);
    assert.ok(hl.card && TAG.test(hl.card.body) && TAG.test(hl.card.tag) && TAG.test(hl.card.line), hl.id + " card");
  }
  assert.match(HALT_CARDS.sweetwater.body, /Teddy steps off the train here \(S1E1 The Original\)/);
  assert.match(HALT_CARDS.sweetwater.body, /S1E2/);
});

test("scenes carry no figures or gore: only props", () => {
  for (const { piece } of buildScenes()) assert.ok(!/figure|head|body|corpse/i.test(piece.name));
});

test("maze-hill scene props read at the 8 m tour standoff: box 0.8 m wide, shovel and cross tall", () => {
  const p = buildScenes().find((s) => s.id === "maze-hill").piece, bb = (g) => { g.computeBoundingBox(); return g.boundingBox; };
  assert.ok(MAZE_SCENE.boxW >= 0.7, "box width constant");
  const box0 = bb(p.geos[0]);
  assert.ok(box0.max.x - box0.min.x >= 0.9 && box0.max.y - box0.min.y >= 0.28, "box geometry is wider than 0.9 m on its rotated footprint and 0.28 m tall");
  const top = Math.max(...p.geos.map((g) => bb(g).max.y)), bottom = Math.min(...p.geos.map((g) => bb(g).min.y));
  assert.ok(top - bottom >= 1.7, `props stand at least 1.7 m tall, got ${(top - bottom).toFixed(2)}`);
});

test("cemetery set has no emissive/glow piece and no fence post at the middle of the north, east or west side (tour: peach block at 8 m)", async () => {
  const { buildCemetery, CEMETERY } = await import("../../js/world/landmarks/cemetery.js");
  const pcs = buildCemetery();
  assert.ok(pcs.every((p) => !p.glow && !p.emissive), "no glow piece");
  const fence = pcs.find((p) => p.name === "fence"), { x, z, half } = CEMETERY;
  for (const [mx, mz] of [[x, z - half], [x + half, z], [x - half, z]]) {
    const near = fence.foot.filter(([fx, fz]) => Math.hypot(fx - mx, fz - mz) < 1.5);
    assert.equal(near.length, 0, `fence post near the side midpoint ${mx},${mz}`);
  }
});
