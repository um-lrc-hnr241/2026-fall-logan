// Landing-view glitches (p2-glitch): 1 dark disc, 2 stray pale lines off the Build signs, 3 dome blob by the church,
// 4 entry card title. Each test fails on main c81cd44 and passes after the fix. Pixels: tests/e2e/t37_glitch.py.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { createLayout } from "../../js/world/layout.js";
import { makeBuilding } from "../../js/world/buildings.js";
import { buildBiome } from "../../js/world/biome.js";
import { initWorld } from "../../js/world/town.js";
import { ORIGIN, TERRAIN } from "../../js/world/biome-data.js";
import { PAL } from "../../js/style/materials.js";
import { cardStrings } from "../../js/ui/entry.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const L = createLayout(town);
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const makeApp = () => ({
  three: { renderer: { shadowMap: { enabled: false, autoUpdate: true, needsUpdate: false }, getDrawingBufferSize: (v) => v.set(1600, 900) }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), canvas: {} },
  layout: L, data: { town }, store: { visited: () => [] },
});

test("1: on the day rig the terrain near the town is no darker than the desert beyond it (no dark disc)", () => {
  for (const tier of ["high", "low"]) {
    const b = buildBiome({ tier });
    b.setRig("day");
    const g = b.terrain.mesh.geometry, pos = g.getAttribute("position"), col = g.getAttribute("color");
    const end = b.terrain.ribbonVertexStart; // terrain vertices first, ribbons (road, rails, banks) after
    let nearMin = Infinity, far = [];
    for (let i = 0; i < end; i++) {
      const r = Math.hypot(pos.getX(i) - ORIGIN[0], pos.getZ(i) - ORIGIN[1]);
      const l = lum(col.getX(i), col.getY(i), col.getZ(i));
      if (r < 300) nearMin = Math.min(nearMin, l); else if (r < 420) far.push(l);
    }
    const d = new THREE.Color(TERRAIN.desert); // P3-10b: the old ground stops at r 150, so compare with the desert colour itself
    const farMean = far.length ? far.reduce((a, c) => a + c, 0) / far.length : lum(d.r, d.g, d.b);
    assert.ok(nearMin >= farMean * 0.95, `${tier}: darkest near vertex ${nearMin.toFixed(4)} vs desert ${farMean.toFixed(4)}`);
    // the night look keeps its dark ground by the lanterns
    b.setRig("night");
    const c2 = b.terrain.mesh.geometry.getAttribute("color"), t = new THREE.Color(TERRAIN.ground);
    assert.ok(Math.abs(c2.getX(0) - t.r) < 1e-6 && Math.abs(c2.getZ(0) - t.b) < 1e-6, `${tier}: night centre vertex is the night ground colour`);
  }
});

test("1: the day colours survive a tier rebuild", () => {
  const b = buildBiome({ tier: "high" });
  b.setRig("day");
  b.setTier("low");
  const col = b.terrain.mesh.geometry.getAttribute("color"), d = new THREE.Color(TERRAIN.desert);
  assert.ok(Math.abs(col.getX(0) - d.r) < 1e-6, "centre vertex is desert after setTier on the day rig");
});

test("2: the day rig colours everything above a falsefront's roof (parapet cap) dark; the night colours stay main's", () => {
  const rim = new THREE.Color(PAL.rim), rimL = lum(rim.r, rim.g, rim.b);
  const fronts = L.places().filter((p) => p.variant === "falsefront");
  assert.ok(fronts.length >= 3);
  for (const p of fronts) {
    const spec = { ...p, x: 0, z: 0, rot: 0 }; // local frame: front at +z, x across the front
    const bd = makeBuilding(spec);
    let caps = 0;
    for (const part of bd.solid) {
      part.geo.computeBoundingBox();
      if (part.geo.boundingBox.min.y < spec.h - 0.01 || part.outline) continue; // un-outlined parts on or above the roof plane
      const c = part.geo.getAttribute("color"), d = part.geo.getAttribute("colorDay");
      assert.ok(d, `${p.id}: the sign cap has a day colour`);
      assert.ok(lum(d.getX(0), d.getY(0), d.getZ(0)) < rimL * 0.5, `${p.id}: day cap is dark`);
      const want = new THREE.Color(spec.state === "coming" ? PAL.comingStrip : PAL.trim);
      assert.ok(Math.abs(c.getX(0) - want.r) < 1e-6 && Math.abs(c.getY(0) - want.g) < 1e-6, `${p.id}: night colour is main's (${spec.state === "coming" ? "comingStrip" : "trim"})`);
      assert.ok(part.geo.boundingBox.max.x > (spec.w + 0.3) / 2, `${p.id}: night cap keeps main's width`);
      caps++;
    }
    assert.ok(caps >= 1, `${p.id}: cap found`);
  }
});

test("3: on the day rig the plaza disc is not drawn and the street is not the night colour; night restores both", async () => {
  const w = await initWorld(makeApp());
  const plaza = w.root.getObjectByName("plaza"), road = w.root.getObjectByName("road");
  w.setRig("day");
  assert.equal(plaza.visible, false, "plaza hidden by day");
  assert.notEqual(road.material.color.getHex(), new THREE.Color(PAL.road).getHex(), "street is not the dark night colour by day");
  assert.equal(road.material.polygonOffset, true, "day street is depth-offset (z-fight with the terrain)");
  w.setRig("night");
  assert.equal(road.material.polygonOffset, false, "night street material is untouched");
  assert.equal(plaza.visible, true, "plaza back at night");
  assert.equal(road.material.color.getHex(), new THREE.Color(PAL.road).getHex(), "night street colour");
});

test("4: the entry card title is the team name 'Team Logan' (town.json team), not the gate label", () => {
  assert.equal(town.team, "Team Logan");
  assert.equal(cardStrings(town, false).title, "Team Logan");
  const gate = town.places.find((p) => p.id === "gate");
  assert.notEqual(cardStrings(town, false).title, gate.label);
  // without a team field the gate label is still the fallback
  assert.equal(cardStrings({ places: town.places }, false).title, gate.label);
});
