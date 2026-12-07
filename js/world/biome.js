// js/world/biome.js (p2-03 WP-R3b): the far Westworld park around the town, as three draw objects:
//   ground              the polar terrain + ribbons (terrain.js; toon, scene fog ON)
//   biome-silhouettes   ONE MeshBasicMaterial, fog OFF, holding every placed piece plus the river surface. Two baked colour
//                       attributes (colorNight / colorDay); setRig re-points `color`, so no material change, no recompile.
//   biome-glows         THREE.Points: 3 camp fires, 4 ranch windows, 2 far cabins (night only, additive, depth-tested)
// Nothing here casts or receives moon shadows (except the terrain inside the town), is outlined, or is pickable.
// R4 reads track / road / anchors / glows.setLevel; nothing in here moves.
import * as THREE from "three";
import {
  ORIGIN, BUTTES, NEAR_MESAS, WALLS, RIVER, ROAD, RANCH_ROAD, TRACK, LANDMARKS, CROSSINGS, GLOWS, TIER_DETAIL, MESA_CLEAR,
  riverPath, roadPath, ranchRoadPath, trackPath, distToPolyline, polylineLength,
} from "./biome-data.js";
import { makeTerrain, ribbonLift } from "./terrain.js";
import { Mesher, TAGS, butte, canyonWall, river, ranch, cattle, camp, mazeHill, trestle, bridge, poles, cabin, scatter, bakeColors } from "./biome-kit.js";

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const coarse = (p, k) => p.filter((_, i) => i % k === 0 || i === p.length - 1);
const COARSE = { river: coarse(riverPath, 2), road: coarse(roadPath, 4), ranchRoad: ranchRoadPath, track: coarse(trackPath, 3) };

function softDot() {
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(x - 15.5, y - 15.5) / 16, a = clamp01(1.7 * (1 - d)), k = Math.round(255 * Math.min(1, a * a * (3 - 2 * a)));
    data.set([255, 255, 255, k], (y * n + x) * 4);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

/** Placement guard shared by scrub, boulders, cattle and dust-devil anchors: clear of water, roads, track, structures and buttes. */
function makeOk() {
  const L = LANDMARKS;
  const spots = [L.ranch.house, L.ranch.barn, L.ranch.windmill, L.ranch.corral, L.camp, L.mazeHill, CROSSINGS.trestle, CROSSINGS.bridge, ...L.cabins];
  return (x, z, pad = 6) => {
    if (Math.hypot(x - ORIGIN[0], z - ORIGIN[1]) < 140) return false;
    if (distToPolyline(COARSE.river, x, z) < 22 + pad || distToPolyline(COARSE.road, x, z) < 6 + pad || distToPolyline(COARSE.ranchRoad, x, z) < 6 + pad || distToPolyline(COARSE.track, x, z) < 8 + pad) return false;
    for (const s of spots) if (Math.hypot(x - s.x, z - s.z) < (s.r || 12) + 12 + pad) return false;
    for (const b of [...BUTTES, ...NEAR_MESAS]) if (Math.hypot(x - b.x, z - b.z) < b.r + 6) return false;
    return true;
  };
}

function nearestDir(path, x, z) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < path.length; i++) { const d = Math.hypot(path[i][0] - x, path[i][1] - z); if (d < bd) { bd = d; bi = i; } }
  const a = path[Math.max(0, bi - 1)], b = path[Math.min(path.length - 1, bi + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

/** Everything placed on the landscape for one tier -> {M, counts, anchors}. */
function buildPieces(tier, surf) {
  const D = TIER_DETAIL[tier] || TIER_DETAIL.high, M = new Mesher(), ok = makeOk();
  const lift = (d) => ribbonLift(d) * 1.5 + 0.1;
  const anchors = { birdPerches: [] };
  BUTTES.forEach((b, i) => butte(M, b, D, surf, 1000 + i));
  NEAR_MESAS.forEach((b, i) => { const t = butte(M, b, { ...D, tiers: 2, sides: Math.max(7, D.sides) }, surf, 2000 + i); anchors.birdPerches.push(t); });
  WALLS.forEach((w, i) => canyonWall(M, w, D, surf, 3000 + i, Object.values(TRACK.portals)));
  river(M, riverPath, (d) => 14 + 10 * clamp01((d - 400) / 400), surf, lift);
  ranch(M, LANDMARKS.ranch, surf);
  const corral = LANDMARKS.ranch.corral;
  const cows = cattle(M, LANDMARKS.ranch.herd, D.cattle, surf, 4000, (x, z) => Math.hypot(x - corral.x, z - corral.z) < corral.r + 4 || distToPolyline(COARSE.river, x, z) < 22);
  camp(M, LANDMARKS.camp, surf);
  mazeHill(M, LANDMARKS.mazeHill, surf);
  const tr = nearestDir(trackPath, CROSSINGS.trestle.x, CROSSINGS.trestle.z), rd = nearestDir(roadPath, CROSSINGS.bridge.x, CROSSINGS.bridge.z);
  trestle(M, CROSSINGS.trestle, tr[0], tr[1], surf, ribbonLift);
  bridge(M, CROSSINGS.bridge, rd[0], rd[1], surf, ribbonLift);
  const poleCount = poles(M, trackPath, D.poleEvery, D.poleR, surf, ribbonLift);
  LANDMARKS.cabins.forEach((c, i) => cabin(M, c, surf, 5000 + i));
  scatter(M, D.scrub, D.boulders, surf, 6000, ok, (x, z) => Math.hypot(x - MESA_CLEAR.x, z - MESA_CLEAR.z) < MESA_CLEAR.r);
  // dust-devil anchors: 4 flat points in the near ring
  anchors.dustDevils = [];
  for (let k = 0, tries = 0; anchors.dustDevils.length < 4 && tries < 200; tries++) {
    const a = ((k + 0.5) / 4) * Math.PI * 2 + tries * 0.37, r = 220 + ((tries * 53) % 140), x = ORIGIN[0] + r * Math.cos(a), z = ORIGIN[1] + r * Math.sin(a);
    if (ok(x, z, 20)) { anchors.dustDevils.push({ x, y: surf(x, z), z }); k++; }
  }
  return { M, counts: { cattle: cows.length, poles: poleCount, tris: M.tris }, anchors };
}

/**
 * buildBiome({tier}) -> biome = {group, terrain, silhouettes, glows, surfaceAt, track, road, river, anchors, setRig, setTier, stats}
 * terrain is the terrain API ({mesh, surfaceAt, tris, rebuild}); silhouettes and glows are THREE objects.
 */
export function buildBiome({ tier = "high" } = {}) {
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const state = { tier: TIER_DETAIL[tier] ? tier : "high", rig: "night", buildMs: 0, counts: null };
  const terrain = makeTerrain(state.tier);
  const surfaceAt = (x, z) => terrain.surfaceAt(x, z);

  const group = new THREE.Group();
  group.name = "biome";
  group.userData.noOutline = true;

  const silMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false, side: THREE.DoubleSide });
  const silhouettes = new THREE.Mesh(new THREE.BufferGeometry(), silMat);
  silhouettes.name = "biome-silhouettes";
  silhouettes.castShadow = false; silhouettes.receiveShadow = false; silhouettes.frustumCulled = false; silhouettes.userData.noOutline = true;

  // ---- glows ----
  const names = ["camp0", "camp1", "camp2", "ranch", "cabins"];
  const lists = { camp0: [], camp1: [], camp2: [], ranch: [], cabins: [] };
  const pts = [], cols = [], base = [];
  const addGlow = (name, x, y, z, hex) => { lists[name].push(pts.length / 3); pts.push(x, y, z); const c = new THREE.Color(hex); base.push(c.r, c.g, c.b); cols.push(c.r, c.g, c.b); };
  GLOWS.camp.forEach(([x, z], i) => addGlow("camp" + i, x, surfaceAt(x, z) + 0.7, z, GLOWS.colors.camp));
  for (const [x, y, z] of GLOWS.ranch) addGlow("ranch", x, y, z, GLOWS.colors.ranch);
  GLOWS.cabins.forEach(([x, z]) => addGlow("cabins", x, surfaceAt(x, z) + 1.4, z, GLOWS.colors.cabins));
  const gg = new THREE.BufferGeometry();
  gg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const colAttr = new THREE.Float32BufferAttribute(cols, 3);
  gg.setAttribute("color", colAttr);
  const glowMat = new THREE.PointsMaterial({
    size: GLOWS.sizePx, sizeAttenuation: false, vertexColors: true, map: softDot(), transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, depthTest: true, fog: false, toneMapped: false,
  });
  const glows = new THREE.Points(gg, glowMat);
  glows.name = "biome-glows"; glows.frustumCulled = false; glows.castShadow = false; glows.receiveShadow = false; glows.userData.noOutline = true;
  glows.setLevel = (name, k) => {
    const idx = lists[name];
    if (!idx) return;
    const kk = Math.max(0, Math.min(1.5, k));
    for (const i of idx) for (let c = 0; c < 3; c++) colAttr.array[i * 3 + c] = base[i * 3 + c] * kk;
    colAttr.needsUpdate = true;
  };
  glows.names = names;
  glows.count = pts.length / 3;

  // ---- silhouettes ----
  const anchors = {};
  function buildSilhouettes() {
    const { M, counts, anchors: an } = buildPieces(state.tier, surfaceAt);
    const old = silhouettes.geometry;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(M.pos, 3));
    const night = new THREE.BufferAttribute(bakeColors(M, "night"), 3), day = new THREE.BufferAttribute(bakeColors(M, "day"), 3);
    geo.setAttribute("colorNight", night);
    geo.setAttribute("colorDay", day);
    geo.setAttribute("color", state.rig === "day" ? day : night);
    const tags = new Uint8Array(M.tag.length * 3);
    for (let t = 0; t < M.tag.length; t++) tags.fill(M.tag[t], t * 3, t * 3 + 3);
    geo.userData = { tags, tagNames: TAGS, pieces: M.pieces };
    silhouettes.geometry = geo;
    if (old) old.dispose();
    state.counts = counts;
    Object.assign(anchors, an);
  }

  // ---- paths for R4 ----
  const mkPath = (poly, step, yLift, lifted = true) => {
    const points = new Float32Array(poly.length * 3);
    poly.forEach((p, i) => { points[i * 3] = p[0]; points[i * 3 + 1] = surfaceAt(p[0], p[1]) + (lifted ? ribbonLift(Math.hypot(p[0] - ORIGIN[0], p[1] - ORIGIN[1])) : 0) + yLift; points[i * 3 + 2] = p[1]; });
    const length = polylineLength(poly);
    const sample = (s) => {
      const f = Math.max(0, Math.min(poly.length - 1, s / step)), i = Math.min(poly.length - 2, Math.floor(f)), u = f - i;
      const a = i * 3, b = (i + 1) * 3, x = points[a] + (points[b] - points[a]) * u, y = points[a + 1] + (points[b + 1] - points[a + 1]) * u, z = points[a + 2] + (points[b + 2] - points[a + 2]) * u;
      const dx = points[b] - points[a], dz = points[b + 2] - points[a + 2];
      return { x, y, z, yaw: Math.atan2(-dx, -dz) }; // yaw 0 looks toward -z (layout.js convention)
    };
    return { points, length, sample, step };
  };
  const track = mkPath(trackPath, TRACK.sample, 0.15, false); // train poses: the same ground the rail mesh uses (heightAt beyond r 150), +0.15, no ribbon lift
  const zAt = (s) => track.sample(s).z;
  let stopS = 0; // arc length where the train's nose stops: z = 60
  for (let s = 0; s <= track.length; s += TRACK.sample) if (zAt(s) >= TRACK.stopZ) { stopS = s; break; }
  track.stopS = stopS;
  track.portals = { n: 0, se: track.length };
  const road = mkPath(roadPath, 5, 0.1);
  const riverApi = { points: Float32Array.from(riverPath.flatMap((p) => [p[0], surfaceAt(p[0], p[1]) + ribbonLift(Math.hypot(p[0] - ORIGIN[0], p[1] - ORIGIN[1])) * 1.5 + 0.1, p[1]])) };

  buildSilhouettes();
  group.add(terrain.mesh, silhouettes, glows);

  anchors.campFires = GLOWS.camp.map(([x, z]) => ({ x, y: surfaceAt(x, z) + 0.7, z }));
  const hs = LANDMARKS.ranch.house;
  anchors.ranchChimney = { x: hs.x - 3.2, y: surfaceAt(hs.x, hs.z) + hs.h + 2.4, z: hs.z - 1.2 };
  anchors.buttesForBirds = anchors.birdPerches;

  function setRig(name) {
    state.rig = name === "day" ? "day" : "night";
    const g = silhouettes.geometry;
    g.setAttribute("color", g.getAttribute(state.rig === "day" ? "colorDay" : "colorNight"));
    terrain.setRig(state.rig);
    glows.visible = state.rig === "night";
    return biome;
  }
  function setTier(t) {
    const next = TIER_DETAIL[t] ? t : "high";
    if (next === state.tier) return biome;
    const t1 = typeof performance !== "undefined" ? performance.now() : 0;
    state.tier = next;
    terrain.rebuild(next);
    buildSilhouettes();
    state.rebuildMs = (typeof performance !== "undefined" ? performance.now() : 0) - t1;
    return biome;
  }
  const trisOf = (geo) => (geo.index ? geo.index.count : geo.getAttribute("position").count) / 3;
  function stats() {
    const sil = trisOf(silhouettes.geometry);
    return {
      tier: state.tier, rig: state.rig,
      calls: 2 + (glows.visible ? 1 : 0), // ground + silhouettes (+ glows at night)
      tris: { terrain: terrain.terrainTris, ribbons: terrain.ribbonTris, silhouettes: sil, total: terrain.tris + sil },
      points: glows.count, cattle: state.counts.cattle, poles: state.counts.poles, buildMs: state.buildMs, rebuildMs: state.rebuildMs ?? null,
    };
  }

  const biome = {
    group, terrain, ground: terrain.mesh, silhouettes, glows, surfaceAt, track, road, river: riverApi, anchors,
    get tier() { return state.tier; }, get rig() { return state.rig; },
    setRig, setTier, stats,
  };
  state.buildMs = (typeof performance !== "undefined" ? performance.now() : 0) - t0;
  void ROAD; void RANCH_ROAD; void RIVER;
  return biome;
}
