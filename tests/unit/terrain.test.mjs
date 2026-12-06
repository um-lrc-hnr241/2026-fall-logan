import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { makeTerrain, ribbonLift } from "../../js/world/terrain.js";
import { ORIGIN, CAMERA_FAR, TERRAIN } from "../../js/world/biome-data.js";
import { SKY_RADIUS } from "../../js/style/sky.js";
import { createLayout } from "../../js/world/layout.js";
import { initWorld } from "../../js/world/town.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const dO = (x, z) => Math.hypot(x - ORIGIN[0], z - ORIGIN[1]);

for (const tier of ["high", "medium", "low"]) {
  test(`5 (${tier}): surfaceAt: the town fan is flat 0 and the mesh stops at r 150; beyond it surfaceAt is height.js (P3-10b)`, () => {
    const T = makeTerrain(tier);
    const rnd = rng(42), rc = new THREE.Raycaster(), mesh = T.mesh;
    mesh.updateMatrixWorld();
    let relief = 0;
    for (let i = 0; i < 300; i++) {
      const r = Math.sqrt(rnd()) * 1290, a = rnd() * Math.PI * 2, x = ORIGIN[0] + r * Math.cos(a), z = ORIGIN[1] + r * Math.sin(a);
      rc.set(new THREE.Vector3(x, 500, z), new THREE.Vector3(0, -1, 0));
      mesh.material.side = THREE.DoubleSide;
      const hit = rc.intersectObject(mesh, false);
      if (r < 149) {
        assert.ok(hit.length > 0, `hit at ${x.toFixed(0)},${z.toFixed(0)}`);
        assert.ok(Math.abs(Math.min(...hit.map((h) => h.point.y)) - T.surfaceAt(x, z)) < 1e-4);
        assert.equal(T.surfaceAt(x, z), 0, "flat town ground");
      } else if (r > 152) {
        assert.equal(hit.length, 0, `no old ground beyond the town at r=${r.toFixed(0)}`); // chunks.js draws it
        if (T.surfaceAt(x, z) > 1) relief++;
      }
    }
    assert.ok(relief > 10, "relief exists in the far ring: " + relief);
  });

  test(`6 (${tier}): every ribbon vertex sits ribbonLift(d) above surfaceAt; mesh is named ground`, () => {
    const T = makeTerrain(tier), g = T.mesh.geometry, pos = g.getAttribute("position");
    assert.equal(T.mesh.name, "ground");
    assert.ok(pos.count > T.ribbonVertexStart);
    for (let i = T.ribbonVertexStart; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const lift = y - T.surfaceAt(x, z), want = ribbonLift(dO(x, z));
      assert.ok(lift >= want - 0.05 && lift <= want + 0.05, `vertex ${i}: lift ${lift} want ${want}`);
      assert.ok(lift > 0.04, "above the terrain");
    }
    // terrain vertices lie exactly on the surface
    for (let i = 0; i < T.ribbonVertexStart; i += 37) assert.ok(Math.abs(pos.getY(i) - T.surfaceAt(pos.getX(i), pos.getZ(i))) < 1e-3);
  });
}

test("terrain budget: tris per tier (terrain + ribbons) fit p2-03 2.7 / master Section 3; build is quick", () => {
  const caps = { high: 4500, medium: 4500, low: 2000 };
  for (const [tier, cap] of Object.entries(caps)) {
    const t0 = performance.now(), T = makeTerrain(tier), ms = performance.now() - t0;
    assert.ok(T.tris <= cap, `${tier}: ${T.tris} > ${cap}`);
    assert.ok(ms < 100, `${tier} build ${ms} ms`);
    assert.equal(T.mesh.geometry.index.count / 3, T.tris);
  }
});

test("9 (terrain part): terrain keeps scene fog, receives but never casts shadow, is not outlined, no tier rebuild changes the material", () => {
  const T = makeTerrain("high"), mat = T.mesh.material, v = mat.version;
  assert.equal(mat.fog, true);
  assert.equal(T.mesh.castShadow, false);
  assert.equal(T.mesh.receiveShadow, true);
  assert.equal(T.mesh.userData.noOutline, true);
  assert.ok(T.mesh.geometry.getAttribute("color"));
  const tris = T.tris;
  T.rebuild("low");
  assert.ok(T.tris < tris && T.tier === "low");
  T.rebuild("high");
  assert.equal(T.tris, tris);
  assert.equal(mat.version, v);
});

function makeApp() {
  return {
    three: { renderer: { shadowMap: { enabled: false, autoUpdate: true, needsUpdate: false }, getDrawingBufferSize: (v) => v.set(1600, 900) }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), canvas: {} },
    layout: createLayout(town), data: { town }, store: { visited: () => [] },
  };
}

test("11: initWorld has no mesas and no 1400 m plane; terrain covers the far ring; camera far (1400) > sky radius", async () => {
  const app = makeApp();
  const w = await initWorld(app);
  assert.equal(app.three.scene.getObjectByName("mesas"), undefined);
  assert.equal(w.mesas, undefined);
  const meshes = []; app.three.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) assert.ok(!(m.geometry.parameters && m.geometry.parameters.width === 1400 && m.geometry.parameters.height === 1400), "no flat 1400 m plane");
  const ground = meshes.filter((m) => m.name === "ground");
  assert.equal(ground.length, 1);
  ground[0].geometry.computeBoundingBox();
  assert.ok(ground[0].geometry.boundingBox.max.x - ground[0].geometry.boundingBox.min.x <= 400, "P3-10b: the old ground is the town only (chunks.js draws the land)");
  assert.ok(CAMERA_FAR >= 1400 && CAMERA_FAR > SKY_RADIUS && SKY_RADIUS === 1300);
  assert.equal(typeof w.surfaceAt, "function");
  assert.equal(w.surfaceAt(0, 0), 0);
  const crowdObjs = new Set(); const crowdRoot = app.three.scene.getObjectByName("crowd"); if (crowdRoot) crowdRoot.traverse((o) => crowdObjs.add(o));
  const visible = meshes.filter((m) => m.material.visible !== false && !crowdObjs.has(m)); // p2-02 crowd meshes have their own budget (T33 c)
  assert.ok(visible.length <= 29 - 8, "visible meshes: " + visible.length); // today's 29 with the 8 mesas out (R3b adds 2 net)
  w.setTier("low"); assert.equal(w.terrain.tier, "low"); w.setTier("high"); assert.equal(w.terrain.tier, "high");
  assert.equal(app.three.scene.getObjectByName("ground"), ground[0], "tier change keeps the ground mesh object");
  void TERRAIN;
});

test("main.js asks for the far camera plane from biome-data (no hard-coded 500)", () => {
  const src = readFileSync(new URL("../../js/main.js", import.meta.url), "utf8");
  assert.match(src, /CAMERA_FAR/);
  assert.doesNotMatch(src, /0\.1,\s*500\)/);
});
