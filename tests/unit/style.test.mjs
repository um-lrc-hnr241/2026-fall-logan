import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { PAL, WALL_COLORS, wallColor, toon, glow, toonGradient } from "../../js/style/materials.js";
import { addSmoothNormals, hullMaterial, addHull, outlineGroup } from "../../js/style/outline.js";
import { setupLighting, countLights, TIERS } from "../../js/style/lighting.js";
import { makeSky, makeStars, makeMoon } from "../../js/style/sky.js";
import { bakeColor } from "../../js/world/merge.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));

const lum = (hex) => {
  const c = new THREE.Color(hex);
  const f = (v) => v; // THREE.Color keeps linear components: exactly what WCAG's relative luminance needs
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

test("palette: every town.json colour name maps to a wall colour", () => {
  for (const p of town.places) if (p.kind !== "host") assert.ok(p.color in WALL_COLORS, `${p.id} colour ${p.color}`);
  assert.equal(wallColor("nope"), PAL.walls[0]);
  assert.equal(PAL.rim, 0x9fb0d8);
});

test("N4: sign contrast from hex, open >= 7:1 and coming >= 4.5:1", () => {
  assert.ok(contrast(PAL.signText, PAL.signBoard) >= 7, "open " + contrast(PAL.signText, PAL.signBoard));
  assert.ok(contrast(PAL.comingText, PAL.comingPlate) >= 4.5, "coming " + contrast(PAL.comingText, PAL.comingPlate));
});

test("materials: lifted gradient, cached toon, unlit glow ignores tone mapping", () => {
  const g = toonGradient();
  assert.deepEqual([...g.image.data], [96, 176, 255]);
  assert.equal(g.magFilter, THREE.NearestFilter);
  assert.equal(toon(), toon());
  assert.equal(toon(0x123456), toon(0x123456));
  assert.equal(toon().vertexColors, true);
  assert.equal(toon().isMeshToonMaterial, true);
  assert.equal(glow().toneMapped, false);
  assert.equal(glow(0xffb050).isMeshBasicMaterial, true);
});

test("outline: smoothN averages normals at shared corners and is zero for parts without a rim", () => {
  const a = bakeColor(new THREE.BoxGeometry(2, 2, 2), 0xffffff);
  const b = bakeColor(new THREE.BoxGeometry(1, 1, 1).translate(10, 0, 0), 0xffffff);
  const geo = new THREE.BufferGeometry();
  const merged = [a, b];
  const pos = [], nor = [];
  const flags = [];
  for (const [i, g] of merged.entries()) {
    for (let k = 0; k < g.attributes.position.count; k++) {
      pos.push(g.attributes.position.getX(k), g.attributes.position.getY(k), g.attributes.position.getZ(k));
      nor.push(g.attributes.normal.getX(k), g.attributes.normal.getY(k), g.attributes.normal.getZ(k));
      flags.push(i === 0 ? 1 : 0);
    }
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  addSmoothNormals(geo, Uint8Array.from(flags));
  const s = geo.getAttribute("smoothN");
  for (let i = 0; i < 36; i++) { // every vertex of the first cube sits on a corner: |n| = 1 and the three components equal
    const v = new THREE.Vector3(s.getX(i), s.getY(i), s.getZ(i));
    assert.ok(Math.abs(v.length() - 1) < 1e-5);
    assert.ok(Math.abs(Math.abs(v.x) - Math.abs(v.y)) < 1e-5 && Math.abs(Math.abs(v.y) - Math.abs(v.z)) < 1e-5, "corner normal is diagonal");
  }
  for (let i = 36; i < 72; i++) assert.equal(Math.hypot(s.getX(i), s.getY(i), s.getZ(i)), 0);
});

test("outline: hull is a back-side rim mesh on the same geometry; flagged meshes are skipped", () => {
  assert.equal(hullMaterial().side, THREE.BackSide);
  assert.equal(hullMaterial().color.getHex(), 0x9fb0d8);
  const root = new THREE.Group();
  const m = new THREE.Mesh(bakeColor(new THREE.BoxGeometry(1, 1, 1), 0xffffff), toon());
  const glowMesh = new THREE.Mesh(bakeColor(new THREE.BoxGeometry(1, 1, 1), 0xffffff), glow());
  glowMesh.userData.windowGlow = true;
  const nohull = new THREE.Mesh(bakeColor(new THREE.BoxGeometry(1, 1, 1), 0xffffff), toon()); nohull.userData.noOutline = true;
  root.add(m, glowMesh, nohull);
  assert.equal(outlineGroup(root), 1);
  assert.equal(m.children.length, 1);
  assert.equal(m.children[0].geometry, m.geometry);
  assert.equal(glowMesh.children.length + nohull.children.length, 0);
  const h = addHull(new THREE.Mesh(bakeColor(new THREE.BoxGeometry(1, 1, 1), 0xffffff), toon()));
  assert.ok(h.geometry.getAttribute("smoothN"));
});

test("N5: exactly 2 PointLights on high/medium, 0 on low; moon + hemisphere always; fixed during updates", () => {
  for (const [tier, n] of [["high", 2], ["medium", 2], ["low", 0]]) {
    const scene = new THREE.Scene();
    setupLighting(scene, tier);
    assert.deepEqual(countLights(scene), { point: n, directional: 1, hemisphere: 1 }, tier);
  }
  const scene = new THREE.Scene();
  const rig = setupLighting(scene, "high");
  let adds = 0, removes = 0;
  const add = scene.add.bind(scene), remove = scene.remove.bind(scene);
  scene.add = (...a) => { adds++; return add(...a); };
  scene.remove = (...a) => { removes++; return remove(...a); };
  const doors = [{ x: 0, z: 10 }, { x: 0, z: 40 }];
  for (let i = 0; i < 60; i++) rig.update({ x: 0, y: 1.6, z: 12 + i * 0.3 }, doors);
  rig.setRig("day"); rig.setRig("night");
  assert.equal(adds + removes, 0, "no light added or removed outside a tier change");
  // tier change is the one allowed moment
  rig.applyTier("low");
  assert.equal(countLights(scene).point, 0);
  rig.applyTier("high");
  assert.equal(countLights(scene).point, 2);
});

test("lighting: door light goes to the nearest door within 15 m, else intensity 0", () => {
  const scene = new THREE.Scene();
  const rig = setupLighting(scene, "high");
  rig.update({ x: 0, y: 1.6, z: 30 }, [{ x: 4, z: 28 }, { x: 4, z: 25 }]);
  assert.ok(rig.door.intensity > 0);
  assert.equal(rig.door.position.z, 28);
  rig.update({ x: 0, y: 1.6, z: 80 }, [{ x: 4, z: 28 }]);
  assert.equal(rig.door.intensity, 0);
});

test("rig: night is the moon, day is the warm sun with no night point lights lit; shadow intensity 0.6", () => {
  const scene = new THREE.Scene();
  const rig = setupLighting(scene, "high");
  assert.equal(rig.moon.shadow.intensity, 0.6);
  assert.equal(rig.moon.color.getHex(), 0xbfd2ff);
  assert.equal(scene.background.getHex(), PAL.sky);
  assert.equal(scene.fog.color.getHex(), PAL.fog);
  assert.equal(scene.fog.far, TIERS.high.far);
  rig.setRig("day");
  assert.equal(rig.moon.color.getHex(), 0xfff1dc);
  assert.equal(rig.lantern.intensity, 0);
  assert.equal(scene.fog.near, 400);
  assert.equal(scene.background.getHex(), 0xefe3c8);
  rig.setRig("night");
  assert.ok(rig.lantern.intensity > 0);
  rig.applyTier("low");
  assert.equal(rig.moon.castShadow, false);
  assert.equal(scene.fog.far, TIERS.low.far);
});

test("sky: 600 stars above the horizon, moon disc 9 m at 330 m, 24 degrees up", () => {
  const stars = makeStars();
  assert.equal(stars.geometry.getAttribute("position").count, 600);
  for (let i = 0; i < 600; i++) assert.ok(stars.geometry.getAttribute("position").getY(i) > 0);
  assert.equal(stars.material.size, 1.2);
  assert.equal(stars.material.sizeAttenuation, false);
  const moon = makeMoon();
  assert.ok(Math.abs(moon.position.length() - 330) < 1e-6);
  assert.ok(Math.abs(Math.asin(moon.position.y / 330) * 180 / Math.PI - 24) < 1e-6);
  assert.equal(moon.geometry.parameters.radius, 9);
  assert.equal(moon.material.fog, false);
  const sky = makeSky();
  sky.setRig("day");
  assert.equal(sky.material.uniforms.top.value.getHex(), 0xf4ead6);
  sky.setRig("night");
  assert.equal(sky.material.uniforms.top.value.getHex(), PAL.sky);
});

test("N9: no post-processing anywhere in js/", () => {
  const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".js") ? [p] : []; });
  const root = fileURLToPath(new URL("../../js", import.meta.url));
  for (const f of walk(root)) assert.doesNotMatch(readFileSync(f, "utf8"), /EffectComposer|Bloom|postprocessing/, f);
});
