import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { FOLK_IDS, FOLK_COATS, ARCHETYPES, PIVOTS, folkSpec, tris, HIP } from "../../js/world/crowd-looks-folk.js";
import { HOST_LOOKS } from "../../js/world/hosts.js";
import { buildCrowdGeometry } from "../../js/world/crowd.js";
import { deformPoint, CROWD_GLSL, LEG_SWING, createStateTexture, crowdMaterial, crowdHullMaterial } from "../../js/style/crowd-shader.js";

const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const dist = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
const row = (o = {}) => ({ x: 0, y: 0, z: 0, yaw: 0, phase: 0, legAmp: 0, headYaw: 0, bend: 0, armAmp: 0, visible: 1, lean: 0, raise: 0, ...o });

test("6 archetypes x 3 variants = 18 folk looks, each at most 240 triangles", () => {
  assert.equal(ARCHETYPES.length, 6);
  assert.equal(FOLK_IDS.length, 18);
  for (const id of FOLK_IDS) assert.ok(tris(id) <= 240, `${id} ${tris(id)} tris`);
});

test("no glow parts, no lantern: every part is a plain solid with a part id 0..5", () => {
  for (const id of FOLK_IDS) for (const s of folkSpec(id)) { assert.ok(!("glow" in s)); assert.ok(s.part >= 0 && s.part <= 5); assert.ok(["box", "cyl", "sph", "pln"].includes(s.s)); }
});

test("every crowd coat is at least 60 RGB units from all six host coats", () => {
  const hostCoats = Object.values(HOST_LOOKS).map((l) => l.coat);
  assert.equal(hostCoats.length, 6);
  for (const [a, list] of Object.entries(FOLK_COATS)) for (const c of list) for (const h of hostCoats) assert.ok(dist(c, h) >= 60, `${a} ${c.toString(16)} vs host ${h.toString(16)}: ${dist(c, h).toFixed(0)}`);
});

test("merged geometry carries aFig, aPart and aPivot with one value per vertex; figure indices as given", () => {
  const g = buildCrowdGeometry([{ idx: 0, look: "cowhand-0" }, { idx: 7, look: "washerwoman-2" }]);
  const n = g.getAttribute("position").count;
  assert.equal(g.getAttribute("aFig").count, n); assert.equal(g.getAttribute("aPart").count, n); assert.equal(g.getAttribute("aPivot").count, n);
  assert.equal(g.getAttribute("aPivot").itemSize, 3);
  assert.deepEqual([...new Set(g.getAttribute("aFig").array)].sort(), [0, 7]);
  assert.ok(g.getAttribute("smoothN") && g.getAttribute("color"));
  const parts = new Set(g.getAttribute("aPart").array);
  for (const p of [0, 1, 2, 3, 4, 5]) assert.ok(parts.has(p), "part " + p);
  assert.ok(g.boundingSphere.radius >= 95);
});

test("deformPoint: a foot swings forward by L sin(28 deg) +- 1 mm, the other backward, and idle is the identity", () => {
  const foot = [0.13, 0, 0], L = HIP;
  const f2 = deformPoint([-0.13, 0, 0], 2, PIVOTS[2], row({ phase: Math.PI / 2, legAmp: 1 }));
  const f3 = deformPoint(foot, 3, PIVOTS[3], row({ phase: Math.PI / 2, legAmp: 1 }));
  assert.ok(Math.abs(f2[2] - L * Math.sin(LEG_SWING)) < 1e-3, "left foot forward " + f2[2]);
  assert.ok(Math.abs(f3[2] + L * Math.sin(LEG_SWING)) < 1e-3, "right foot back " + f3[2]);
  const still = deformPoint([0.2, 1.3, 0.1], 0, PIVOTS[0], row());
  assert.deepEqual(still.map((v) => +v.toFixed(9)), [0.2, 1.3, 0.1]);
});

test("deformPoint: yaw, translation, visibility, body bend, head yaw and the hat-tip raise", () => {
  const p = deformPoint([0, 0, 1], 0, PIVOTS[0], row({ x: 5, y: 1, z: 2, yaw: Math.PI / 2 }));
  assert.deepEqual(p.map((v) => +v.toFixed(9)), [6, 1, 2]); // front (+z) turned to +x
  assert.deepEqual(deformPoint([1, 2, 3], 1, PIVOTS[1], row({ x: 5, y: 0.5, z: 7, visible: 0 })), [5, 0.5, 7]);
  const bent = deformPoint([0, 1.8, 0], 0, PIVOTS[0], row({ bend: 0.5 })); // forward pitch moves the head toward +z, lower
  assert.ok(bent[2] > 0.4 && bent[1] < 1.8);
  const turned = deformPoint([0, 1.64, 0.2], 1, PIVOTS[1], row({ headYaw: Math.PI / 2 }));
  assert.ok(Math.abs(turned[0] - 0.2) < 1e-9 && Math.abs(turned[2]) < 1e-9);
  const hand = deformPoint([0.32, 0.76, 0], 5, PIVOTS[5], row({ raise: 1 })); // hat tip: the hand goes up and forward
  assert.ok(hand[1] > 1.4 && hand[2] > 0.2, JSON.stringify(hand));
});

test("shader: the vendored r187 chunks we replace exist, and both materials build with their own cache keys", () => {
  const tex = createStateTexture(4);
  assert.equal(tex.image.width, 4); assert.equal(tex.image.height, 4); assert.equal(tex.image.data.length, 64);
  for (const chunk of ["common", "beginnormal_vertex", "begin_vertex"]) assert.ok(THREE.ShaderChunk[chunk], chunk);
  assert.match(THREE.ShaderLib.toon.vertexShader, /#include <beginnormal_vertex>[\s\S]*#include <begin_vertex>/);
  assert.match(THREE.ShaderLib.basic.vertexShader, /#include <begin_vertex>/);
  const m = crowdMaterial(tex), h = crowdHullMaterial(tex);
  assert.equal(m.customProgramCacheKey(), "logan-crowd"); assert.equal(h.customProgramCacheKey(), "logan-crowd-hull");
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.toon.vertexShader };
  m.onBeforeCompile(shader);
  assert.ok(shader.uniforms.crowdState.value === tex);
  assert.match(shader.vertexShader, /crowdPose\( cPos, objectNormal \)/);
  assert.match(shader.vertexShader, /vec3 transformed = cPos;/);
  const hs = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader };
  h.onBeforeCompile(hs);
  assert.match(hs.vertexShader, /normalMatrix \* cN/);
  assert.match(hs.vertexShader, /crowdPose\( cPos, cN \)/);
  assert.match(CROWD_GLSL, new RegExp(String(LEG_SWING).slice(0, 8))); // the GLSL carries the same swing constant as the JS twin
});

test("faces: every folk look carries eyes, brows, nose and mouth on the head part, at most 240 triangles in all", () => {
  for (const id of FOLK_IDS) {
    const planes = folkSpec(id).filter((s) => s.s === "pln");
    assert.ok(planes.length >= 9, `${id} face planes ${planes.length}`);
    for (const s of planes) assert.equal(s.part, 1, `${id}: face features turn with the head`);
  }
});
