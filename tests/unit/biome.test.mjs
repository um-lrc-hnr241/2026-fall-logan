import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { buildBiome } from "../../js/world/biome.js";
import { BUTTES, GLOWS, ORIGIN, TRACK, COLORS } from "../../js/world/biome-data.js";
import { createLayout } from "../../js/world/layout.js";
import { initWorld } from "../../js/world/town.js";
import { PAL } from "../../js/style/materials.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const HORIZON = lum(new THREE.Color(PAL.horizon));
const triCount = (geo) => (geo.index ? geo.index.count : geo.getAttribute("position").count) / 3;

test("6 (placed meshes): every placed piece's lowest vertex is at or below the terrain at its base (nothing floats)", () => {
  for (const tier of ["high", "low"]) {
    const b = buildBiome({ tier }), g = b.silhouettes.geometry, pos = g.getAttribute("position");
    for (const piece of g.userData.pieces) {
      if (piece.name === "river" || piece.name === "maze-inlay") continue; // water and the inlay sit ON the surface, not in it
      let worst = Infinity;
      for (let v = piece.from * 3; v < (piece.from + piece.tris) * 3; v++) worst = Math.min(worst, pos.getY(v) - b.surfaceAt(pos.getX(v), pos.getZ(v)));
      assert.ok(worst <= 1e-6, `${tier} ${piece.name}: lowest vertex ${worst.toFixed(3)} m above the surface`);
    }
  }
});

test("7: per-tier triangle caps, 3 draw objects, 9 glow points, quick build", () => {
  const caps = { high: { terrain: 4500, sil: 14000 }, medium: { terrain: 4500, sil: 12000 }, low: { terrain: 2000, sil: 5000 } }; // low sil: master Section 3 (5k)
  for (const [tier, cap] of Object.entries(caps)) {
    // best of 3: a single run on a shared, loaded machine spiked past the limit (FLAKY-1); a real slowdown shows in all three
    let b, ms = Infinity;
    for (let i = 0; i < 3; i++) { const t0 = performance.now(); b = buildBiome({ tier }); ms = Math.min(ms, performance.now() - t0); }
    const st = b.stats();
    assert.ok(st.tris.terrain + st.tris.ribbons <= cap.terrain, `${tier} terrain ${st.tris.terrain + st.tris.ribbons}`);
    assert.ok(st.tris.silhouettes <= cap.sil, `${tier} silhouettes ${st.tris.silhouettes}`);
    assert.equal(st.points, 9);
    assert.equal(b.group.children.length, 3);
    assert.deepEqual(b.group.children.map((c) => c.name).sort(), ["biome-glows", "biome-silhouettes", "ground"]);
    assert.equal(st.calls, 3);
    assert.ok(ms < 150, `${tier} build ${ms.toFixed(0)} ms`);
    assert.equal(triCount(b.silhouettes.geometry), st.tris.silhouettes);
  }
  const hi = buildBiome({ tier: "high" }).stats(), lo = buildBiome({ tier: "low" }).stats();
  assert.equal(hi.cattle, 24); assert.equal(lo.cattle, 12); assert.equal(lo.poles, 0); assert.ok(hi.poles > 20);
});

test("8: setRig swaps the colour attribute, keeps the material (version unchanged), hides the glows by day", () => {
  const b = buildBiome({ tier: "medium" }), g = () => b.silhouettes.geometry, mat = b.silhouettes.material, v = mat.version, gv = b.glows.material.version;
  assert.equal(g().getAttribute("color"), g().getAttribute("colorNight"));
  assert.equal(b.glows.visible, true);
  b.setRig("day");
  assert.equal(g().getAttribute("color"), g().getAttribute("colorDay"));
  assert.notEqual(g().getAttribute("colorDay").array[0] + g().getAttribute("colorDay").array[1], g().getAttribute("colorNight").array[0] + g().getAttribute("colorNight").array[1]);
  assert.equal(b.glows.visible, false);
  assert.equal(mat.version, v); assert.equal(b.glows.material.version, gv);
  b.setRig("night");
  assert.equal(g().getAttribute("color"), g().getAttribute("colorNight"));
  assert.equal(b.glows.visible, true);
  // a tier change rebuilds the geometry only: same material object, same rig colours afterwards
  b.setRig("day"); const before = triCount(g());
  b.setTier("low");
  assert.ok(triCount(g()) < before); assert.equal(b.silhouettes.material, mat); assert.equal(mat.version, v);
  assert.equal(g().getAttribute("color"), g().getAttribute("colorDay"), "the rig survives a tier change");
  assert.equal(b.stats().tier, "low");
  // day colours: the river is blue-ish, the night river pale blue; day rock is warm red
  const col = (rig, tag) => { const gg = g(), tg = gg.userData.tags, c = gg.getAttribute(rig === "day" ? "colorDay" : "colorNight"); for (let i = 0; i < tg.length; i++) if (gg.userData.tagNames[tg[i]] === tag) return new THREE.Color(c.getX(i), c.getY(i), c.getZ(i)); return null; };
  const rockDay = col("day", "rock"); assert.ok(rockDay.r > rockDay.b * 1.5, "day rock is warm");
});

test("9: silhouettes and glows are fog-free; nothing in the biome casts or receives shadows, is outlined or is pickable", async () => {
  const b = buildBiome({ tier: "high" });
  assert.equal(b.silhouettes.material.fog, false);
  assert.equal(b.glows.material.fog, false);
  assert.equal(b.terrain.mesh.material.fog, true);
  assert.equal(b.glows.material.blending, THREE.AdditiveBlending);
  assert.equal(b.glows.material.depthTest, true); assert.equal(b.glows.material.depthWrite, false); assert.equal(b.glows.material.sizeAttenuation, false);
  b.group.traverse((o) => { if (o.isMesh || o.isPoints) { assert.equal(o.castShadow, false, o.name); assert.equal(o.userData.noOutline, true, o.name); } });
  assert.equal(b.silhouettes.receiveShadow, false); assert.equal(b.terrain.mesh.receiveShadow, true);
  const app = { three: { renderer: { shadowMap: { enabled: false, autoUpdate: true, needsUpdate: false }, getDrawingBufferSize: (vv) => vv.set(1600, 900) }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), canvas: {} }, layout: createLayout(town), data: { town }, store: { visited: () => [] } };
  const w = await initWorld(app);
  for (const t of w.targets) assert.ok(!w.biome.group.getObjectById(t.id), "biome is not a target");
  assert.equal(w.targets.some((t) => t.parent === w.biome.group), false);
  const inScene = []; app.three.scene.traverse((o) => { if (o === w.biome.group) inScene.push(o); });
  assert.equal(inScene.length, 1);
  w.setRig("day"); assert.equal(w.biome.glows.visible, false); assert.equal(w.biome.rig, "day");
  w.setRig("night"); assert.equal(w.biome.glows.visible, true);
  w.setTier("low"); assert.equal(w.biome.tier, "low");
});

test("10: night readability: every far butte's rock is darker than the horizon colour; its rim and cap are lighter", () => {
  const b = buildBiome({ tier: "high" }), g = b.silhouettes.geometry, c = g.getAttribute("colorNight"), tg = g.userData.tags, names = g.userData.tagNames;
  for (const bt of BUTTES) {
    const piece = g.userData.pieces.find((p) => p.name === bt.id), rock = [], lit = [];
    for (let v = piece.from * 3; v < (piece.from + piece.tris) * 3; v++) {
      const L = lum(new THREE.Color().setRGB(c.getX(v), c.getY(v), c.getZ(v))), tag = names[tg[v]];
      if (tag === "rock") rock.push(L); else lit.push(L);
    }
    rock.sort((x, y) => x - y);
    assert.ok(rock[Math.floor(rock.length / 2)] < HORIZON, `${bt.id} rock median ${rock[Math.floor(rock.length / 2)]} vs horizon ${HORIZON}`);
    assert.ok(lit.reduce((s, x) => s + x, 0) / lit.length > HORIZON, `${bt.id} rim/cap is lighter than the horizon`);
  }
});

test("R4 handles: track samples run portal to portal and stop at the platform, anchors and glow levels", () => {
  const b = buildBiome({ tier: "high" }), tr = b.track;
  assert.ok(tr.length > 2000 && tr.points.length === (tr.length / 5 + 1) * 3 || Math.abs(tr.points.length / 3 - tr.length / 5) < 2);
  const s0 = tr.sample(0), s1 = tr.sample(tr.length), st = tr.sample(tr.stopS);
  assert.ok(Math.hypot(s0.x - TRACK.portals.n[0], s0.z - TRACK.portals.n[1]) < 6 && Math.hypot(s1.x - TRACK.portals.se[0], s1.z - TRACK.portals.se[1]) < 6);
  assert.ok(Math.abs(st.z - TRACK.stopZ) < 5.1 && Math.abs(st.x - TRACK.townX) < 1e-6);
  assert.ok(Math.abs(st.yaw) > 3.0 && Math.abs(st.yaw) <= Math.PI + 1e-9, "heading south at the stop (yaw pi): " + st.yaw);
  assert.ok(st.y > 0 && st.y < 0.5);
  assert.deepEqual(b.track.portals, { n: 0, se: tr.length });
  assert.equal(b.anchors.campFires.length, 3); assert.equal(b.anchors.dustDevils.length, 4);
  assert.equal(b.anchors.buttesForBirds.length, 3);
  for (const p of b.anchors.buttesForBirds) { const d = Math.hypot(p.x - ORIGIN[0], p.z - ORIGIN[1]); assert.ok(d >= 290 && d <= 360, "bird perch distance " + d); }
  assert.ok(b.anchors.ranchChimney.y > 6);
  const col = b.glows.geometry.getAttribute("color"), before = col.getX(0);
  b.glows.setLevel("camp0", 0.5);
  assert.ok(Math.abs(col.getX(0) - before / 2) < 1e-6); assert.equal(col.getX(3), new THREE.Color(GLOWS.colors.camp).r);
  b.glows.setLevel("camp0", 1); assert.ok(Math.abs(col.getX(0) - before) < 1e-6);
  assert.ok(b.road.length > 1000 && b.river.points.length > 100);
  void COLORS;
});

test("12: station, platform and perimeter fence collisions on the real town.json (fail-before: no depot or fence on main)", async () => {
  const { createCollision, MAX_SUBSTEP } = await import("../../js/controls/collide.js");
  const { RUN_SPEED } = await import("../../js/controls/controller.js");
  const L = createLayout(town), c = createCollision(L.colliders(), L.bounds), R = 0.4;
  assert.equal(c.blocked(52, 60, R), true, "the depot is solid");
  assert.equal(c.blocked(57, 60, R), false, "the platform is walkable");
  // the platform edge is the x = 60 bound: running east off it at RUN speed with the worst frame (dt 0.1) stops on the boards
  let p = { x: 58, z: 60 };
  for (let f = 0; f < 20; f++) p = c.move(p.x, p.z, RUN_SPEED * 0.1, 0, R);
  assert.ok(p.x <= 59.6 + 1e-6, "platform edge x " + p.x);
  // P3-08: the invisible perimeter fences are gone; the town box (flag off) is the wall: bound at -59.6 west, -49.6 north, 95.6 south
  p = c.move(-50, 0, -15, 0, R);
  assert.ok(Math.abs(p.x - -59.6) < 1e-3, "west bound x " + p.x);
  for (const [sx, sz, dx, dz] of [[-50, 30, -1, 0], [50, 0, 1, 0], [50, 85, 1, 0], [0, -40, 0, -1], [30, 86, 0.3, 1], [-30, 86, -0.3, 1]]) {
    p = { x: sx, z: sz };
    for (let f = 0; f < 40; f++) p = c.move(p.x, p.z, dx * RUN_SPEED * 0.1, dz * RUN_SPEED * 0.1, R);
    assert.ok(p.x >= -59.6 - 1e-3 && p.x <= 59.6 + 1e-3 && p.z >= -49.6 - 1e-3 && p.z <= 95.6 + 1e-3, `held at ${p.x.toFixed(2)},${p.z.toFixed(2)} from ${sx},${sz}`);
  }
  // walking from the platform straight into the depot slides along its back wall (x 55.5 + r) and keeps moving along z
  p = { x: 58, z: 58 };
  for (let f = 0; f < 10; f++) p = c.move(p.x, p.z, -RUN_SPEED * 0.1, 0.3, R);
  assert.ok(Math.abs(p.x - 55.9) < 0.05 && p.z > 58.5, `slid to ${p.x.toFixed(2)},${p.z.toFixed(2)}`);
  // the platform is reachable from the gate: the walk around the depot's north end is clear
  assert.equal(c.segmentClear({ x: 0, z: 84 }, { x: 45, z: 76 }, R) && c.segmentClear({ x: 45, z: 76 }, { x: 58, z: 76 }, R) && c.segmentClear({ x: 58, z: 76 }, { x: 58, z: 44 }, R), true);
  // thin-wall guard at RUN speed: every collider spans at least 4 sub-steps, and one worst frame (13 m/s x 0.1 s) is substepped
  for (const col of L.colliders()) {
    const half = col.kind === "rect" ? Math.min(col.hw, col.hd) : col.r;
    assert.ok(2 * (half + R) >= 4 * MAX_SUBSTEP - 1e-9, col.id);
  }
  assert.ok(Math.ceil(RUN_SPEED * 0.1 / MAX_SUBSTEP) >= 7);
  const fences = L.props().filter((pr) => pr.type === "fence" && pr.invisible);
  assert.equal(fences.length, 0, "P3-08: no invisible perimeter segments any more");
  assert.ok(L.colliders().length <= 60, "K11: total colliders " + L.colliders().length);
});
