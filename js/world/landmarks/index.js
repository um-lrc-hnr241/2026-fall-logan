// js/world/landmarks/index.js (P3-15a): builds the named places of the land beyond town as merged meshes (one per place) and
// registers them with the world. Called once from main.js. Walking out is enabled by the terrain package; tests teleport.
import * as THREE from "three";
import { mergeChunk, mergeParts } from "../merge.js";
import { glow as glowMat } from "../../style/materials.js";
import { buildEscalante } from "./escalante.js";
import { buildMazeHill } from "./maze-hill.js";
import { buildCemetery } from "./cemetery.js";
import { buildPariah, buildMudas, buildFort, buildEndline, buildGhost, buildWatcherFigure } from "./wave2.js";
import { GHOST } from "./wave2-data.js";
import { buildScenes } from "./scenes.js";
import { buildMesa } from "./mesa.js";

/** Places only drawn within this many metres (hysteresis 30 m): the Mesa is a big lit building, so it is skipped when far away to keep the town view inside its draw budget. */
const RANGE = Object.freeze({ mesa: 300 });
export const PLACES = Object.freeze([["escalante", buildEscalante], ["maze-hill-extras", buildMazeHill], ["cemetery", buildCemetery], ["mesa", buildMesa]]);

function litMesh(parts, name) { // unlit emissive mesh for lit glass, screens and signs (not the town windowGlow: no day/night switch, never outlined)
  const m = new THREE.Mesh(mergeParts(parts, { outline: false }), glowMat());
  m.name = name; m.userData.noOutline = true; m.castShadow = false; m.receiveShadow = false;
  return m;
}

export const PLACES2 = Object.freeze([["pariah", buildPariah], ["las-mudas", buildMudas], ["fort-forlorn-hope", buildFort], ["end-of-the-line", buildEndline], ["ghost-nation-plaque", buildGhost]]);

/** P3-17: the second wave. Merged meshes like wave 1, plus three dark watchers (one shared figure mesh each) that turn toward the player within 30 m. */
export function buildPlaces2() {
  const places = PLACES2.map(([name, build]) => {
    const pieces = build(), mesh = mergeChunk(pieces.flatMap((p) => p.geos.map((geo) => ({ geo, outline: false }))), { name: `place-${name}`, outline: false });
    return { name, pieces, mesh, cx: pieces.reduce((n, q) => n + q.x, 0) / pieces.length, cz: pieces.reduce((n, q) => n + q.z, 0) / pieces.length, hide: false };
  });
  const fig = mergeChunk(buildWatcherFigure().map((geo) => ({ geo, outline: false })), { name: "ghost-watcher", outline: false, castShadow: false });
  const watchers = GHOST.watchers.map((w) => { const m = fig.clone(); m.position.set(w.x, w.y - 0.05, w.z); m.rotation.y = w.yaw; return m; });
  return { places, watchers };
}
const TAU = Math.PI * 2, SHOW_R = 300; // wave-2 meshes draw only within 300 m (they are small; the far fog hides them anyway) so far views keep their draw-call budget
// Small set dressing is useful on arrival, but spends thousands of triangles on
// distant town views. Low keeps complete scene props within 60 m and place
// detail within 90 m (with the existing 30 m hysteresis), without extra draws.
const LOW_DETAIL_R = 90, LOW_SCENE_R = 60;
const LOW_DETAIL_PLACES = new Set(["cemetery", "escalante", "maze-hill-extras"]);
/** Turn each watcher toward (px, pz) at `rate` rad/s when within `range` m. No allocation. */
export function turnWatchers(watchers, px, pz, dt, range = GHOST.turnRange, rate = GHOST.turnRate) {
  for (let i = 0; i < watchers.length; i++) {
    const m = watchers[i], dx = px - m.position.x, dz = pz - m.position.z;
    if (dx * dx + dz * dz > range * range) continue;
    let d = Math.atan2(dx, dz) - m.rotation.y;
    d -= TAU * Math.round(d / TAU);
    const s = rate * dt;
    m.rotation.y += d > s ? s : d < -s ? -s : d;
  }
}

export function buildPlaces() {
  return PLACES.map(([name, build]) => {
    const pieces = build(), parts = (glow) => pieces.filter((p) => !!p.glow === glow).flatMap((p) => p.geos.map((geo) => ({ geo, outline: false })));
    const mesh = mergeChunk(parts(false), { name: `place-${name}`, outline: false }), lit = parts(true); // `glow` pieces (lit glass, screens, signs) draw unlit in a second mesh
    const bb = (mesh.geometry.boundingBox || (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox));
    return { name, pieces, mesh, cx: (bb.min.x + bb.max.x) / 2, cz: (bb.min.z + bb.max.z) / 2, glow: lit.length ? litMesh(lit, `place-${name}-glow`) : null };
  });
}

export function initPlaces(app) {
  let low = false, haltMesh = null;
  const places = buildPlaces();
  if (app.world && app.world.register) app.world.register({ meshes: places.flatMap((p) => (p.glow ? [p.mesh, p.glow] : [p.mesh])), runIn: ["WALK"], setTier: (tier) => {
    if (low && tier !== "low") for (const p of places) if (LOW_DETAIL_PLACES.has(p.name)) p.mesh.visible = true;
    low = tier === "low";
  }, update: (dt, c) => { // distance cull for places with a range (no allocation)
    const q = c && c.pose; if (!q) return;
    for (const p of places) { const r = low && LOW_DETAIL_PLACES.has(p.name) ? LOW_DETAIL_R : RANGE[p.name]; if (!r) continue; const d = Math.hypot(q.x - p.cx, q.z - p.cz), on = p.mesh.visible ? d < r + 30 : d < r - 30; if (on !== p.mesh.visible) { p.mesh.visible = on; if (p.glow) p.glow.visible = on; } }
  }, setRig: (n) => { // day/night ground colour for the buried-church mound
    for (const p of places) { const g = p.mesh.geometry, a = g.getAttribute(n === "day" ? "colorDay" : "colorNight"); if (a) g.setAttribute("color", a); }
  } });
  if (app.hooks && app.hooks.register) app.hooks.register("places.state", (o = {}) => { // test hook: tris per place, and show/hide them to count draw calls
    if (typeof o.visible === "boolean") for (const p of places) if (!o.only || p.name === o.only) { p.mesh.visible = o.visible; if (p.glow) p.glow.visible = o.visible; }
    return places.map((p) => ({ name: p.name, tris: p.mesh.geometry.getAttribute("position").count / 3, visible: p.mesh.visible }));
  });
  const w2 = buildPlaces2();
  if (app.world && app.world.register) app.world.register({ meshes: [...w2.places.map((p) => p.mesh), ...w2.watchers], runIn: ["WALK"], update: (dt, ctx) => {
    if (!ctx || !ctx.pose) return;
    const px = ctx.pose.x, pz = ctx.pose.z;
    for (let i = 0; i < w2.places.length; i++) { const q = w2.places[i], dx = q.cx - px, dz = q.cz - pz; q.mesh.visible = !q.hide && dx * dx + dz * dz < SHOW_R * SHOW_R; }
    for (let i = 0; i < w2.watchers.length; i++) { const m = w2.watchers[i], dx = m.position.x - px, dz = m.position.z - pz; m.visible = dx * dx + dz * dz < SHOW_R * SHOW_R; }
    turnWatchers(w2.watchers, px, pz, dt);
  } });
  if (app.hooks && app.hooks.register) app.hooks.register("places2.state", (o = {}) => { // test hook: tris per wave-2 place, watcher yaws
    if (typeof o.visible === "boolean") for (const p of w2.places) if (!o.name || p.name === o.name) { p.hide = !o.visible; p.mesh.visible = o.visible; } // o.name: toggle one place
    return { places: w2.places.map((p) => ({ name: p.name, tris: p.mesh.geometry.getAttribute("position").count / 3, visible: p.mesh.visible })), watchers: w2.watchers.map((m) => ({ x: m.position.x, z: m.position.z, yaw: m.rotation.y })) };
  });
  const sc = buildScenes().map(({ id, piece }) => ({ id, piece, mesh: mergeChunk(piece.geos.map((geo) => ({ geo, outline: false })), { name: `place-scene-${id}`, outline: false }), hide: false })); // scene-props: one small set piece per landmark
  if (app.world && app.world.register) app.world.register({ meshes: sc.map((s) => s.mesh), runIn: ["WALK"], update: (dt, ctx) => {
    if (!ctx || !ctx.pose) return;
    if (low && app.three && app.three.scene) { // halt-scene dressing (one merged mesh for all halts, train/halts.js): low draws it only near a halt
      haltMesh = haltMesh || app.three.scene.getObjectByName("ride-halt-scenes");
      if (haltMesh) { const on0 = haltMesh.visible, lim = LOW_SCENE_R + (on0 ? 30 : 0); let on = false; for (const [hx, hz] of haltMesh.userData.centers || []) if (Math.hypot(ctx.pose.x - hx, ctx.pose.z - hz) < lim) { on = true; break; } haltMesh.visible = on; }
    } else if (haltMesh && !haltMesh.visible) haltMesh.visible = true;
    const r = low ? LOW_SCENE_R : SHOW_R;
    for (const s of sc) { const dx = s.piece.x - ctx.pose.x, dz = s.piece.z - ctx.pose.z; s.mesh.visible = !s.hide && dx * dx + dz * dz < r * r; }
  } });
  if (app.hooks && app.hooks.register) app.hooks.register("scenes.state", (o = {}) => {
    if (typeof o.visible === "boolean") for (const s of sc) if (!o.id || s.id === o.id) { s.hide = !o.visible; s.mesh.visible = o.visible; }
    return sc.map((s) => ({ id: s.id, tris: s.mesh.geometry.getAttribute("position").count / 3, visible: s.mesh.visible }));
  });
  return places;
}
