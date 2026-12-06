// js/world/crowd.js (p2-02 WP-C1): renders the crowd. createCrowd(app, layout, tier) ->
//   {root, sim, update(dt, player), setTier(t), setEnabled(on), signal(name, detail), state(), stats(), enabled}
// Townsfolk are ONE merged mesh (+ one rim hull on High and Medium) posed on the GPU from a state texture the sim fills
// once per frame (js/style/crowd-shader.js): 2 draw calls on High and Medium, 1 on Low. No shadow casting (the moon shadow
// map is static), no raycast, never in world.targets. The sim runs in WALK only (K9) and stops with world.pause().
// P3-02: holdUpdate() turns held figures to the player in TALK, and the bounding sphere grows past TOWN_SPHERE for figures posted
// outside the town. BUG-4: the sim gets layout.crowdObstacles() (walls, porch posts, clutter, lamps, troughs, well, hosts, standing
// figures; standable colliders with a finite top are dropped), and each visible folk is a soft dynamic collider for the player
// (controls.collision.addDynamic), so the player cannot walk through people and people give way to the player.
// P3-07: named figures (crowd-looks-named.js, added by addNamed from data/cast.json) share the folk mesh and hull in every tier.
import * as THREE from "three";
import { createCrowdSim } from "./crowd-sim.js";
import { heightAt as groundHeight } from "./height.js";
import { folkParts, FOLK_SHOW_LOOK } from "./crowd-looks-folk.js";
import { namedParts, isNamedLook } from "./crowd-looks-named.js";
import { mergeParts, bakeColor } from "./merge.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { addHull } from "../style/outline.js";
import { createStateTexture, crowdMaterial, crowdHullMaterial } from "../style/crowd-shader.js";

export const TOWN_SPHERE = { center: [0, 2, 23], radius: 95 }; // one bounding sphere over the whole town: no per-figure culling
const FIGURE_R = 3; // metres around a figure's post or route point for the bounding sphere
export const MAX_NAMED = 32; // state-texture columns held back for named figures
const MAX_PLAYER_SPEED = 20; // above this (a teleport / setPose) the velocity estimate is dropped

/** Walls only: standable decks, troughs and crates (finite top) are not obstacles for the walkers' lanes. */
export const crowdColliders = (list) => list.filter((c) => c.top === undefined || c.top === Infinity);

/** Town sphere grown to hold points ([[x, z]]) outside it. */
export function boundsFor(points) {
  const sphere = new THREE.Sphere(new THREE.Vector3(...TOWN_SPHERE.center), TOWN_SPHERE.radius);
  const [cx, , cz] = TOWN_SPHERE.center;
  for (const [x, z] of points) {
    if (Math.hypot(x - cx, z - cz) + FIGURE_R <= TOWN_SPHERE.radius) continue;
    sphere.union(new THREE.Sphere(new THREE.Vector3(x, 2, z), FIGURE_R));
  }
  return sphere;
}

/** Merge the parts of every listed figure into one geometry carrying aFig / aPart / aPivot. */
/** Parts of a look id: a named look (dolores, mib, ...) or a folk archetype look. */
export const partsOfLook = (look) => (isNamedLook(look) ? namedParts(look) : folkParts(look));

export function buildCrowdGeometry(list, points = [], partsOf = partsOfLook) {
  const parts = [];
  for (const { idx, look, broom } of list) {
    const ps = partsOf(look);
    if (broom) ps.push({ geo: broomGeometry(), part: BROOM_PART, pivot: BROOM_PIVOT }); // sweepers: a broom in the shared mesh, shown by the state texture (no extra draw call)
    for (const p of ps) {
      const n = p.geo.getAttribute("position").count, fig = new Float32Array(n).fill(idx), part = new Float32Array(n).fill(p.part), piv = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) piv.set(p.pivot, i * 3);
      p.geo.setAttribute("aFig", new THREE.BufferAttribute(fig, 1));
      p.geo.setAttribute("aPart", new THREE.BufferAttribute(part, 1));
      p.geo.setAttribute("aPivot", new THREE.BufferAttribute(piv, 3));
      parts.push({ geo: p.geo, outline: true });
    }
  }
  const geo = mergeParts(parts, { outline: true });
  if (geo) geo.boundingSphere = boundsFor(points);
  return geo;
}

export const BROOM_PART = 6, BROOM_PIVOT = [0, 1.4, 0]; // posed with the arms: shoulder height
/** A broom in figure-local space, held in the right hand (x 0.32): ash handle from the floor to 1.4 m, a straw head at the foot, binding above it. */
export function broomGeometry() {
  // 20 triangles (the crowd mesh is drawn twice with its hull on Medium/High, and the Medium crowd budget is tight): open-ended 4-sided handle, open-ended 6-sided straw head with the binding as its darker top band
  const parts = [[new THREE.CylinderGeometry(0.02, 0.02, 1.4, 4, 1, true).translate(0.32, 0.7, 0.06), 0x8a6a40], [new THREE.CylinderGeometry(0.05, 0.14, 0.3, 6, 1, true).translate(0.32, 0.15, 0.06), 0xd8b860]];
  return mergeGeometries(parts.map(([g, c]) => bakeColor(g, c)));
}

export function createCrowd(app, layout, tier = "high") {
  const data = layout.crowd();
  const decks = layout.boardwalks();
  const caps = (typeof window !== "undefined" && window.LOGAN_CAPS) || {};
  const heightAt = (x, z) => { for (const d of decks) if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d.y; return groundHeight(x, z) + 0.02; }; // town: 0.02 (the ground is flat inside r 150); out in the land: the terrain
  const walls = crowdColliders(layout.crowdObstacles());
  const sim = createCrowdSim({
    graph: data.graph, figures: data.figures, obstacles: walls, doors: layout.doorLines(), bounds: layout.bounds, heightAt, seed: 1337,
    reducedMotion: !!caps.reducedMotion,
  });
  let hooked = false; // the hooks registry may not exist yet while the world is built: register on the first update
  const hookUp = () => { if (!hooked && app && app.hooks && typeof app.hooks.register === "function") { hooked = true; app.hooks.register("crowdObstacles", () => layout.crowdObstacles()); app.hooks.register("crowd.named", () => api.named()); app.hooks.register("crowd.held", () => api.held()); } }; // read-only, for tests
  const width = Math.max(1, sim.figures.length) + MAX_NAMED; // spare columns for named figures added later (addNamed)
  const tex = createStateTexture(width);
  const buf = tex.image.data;
  const root = new THREE.Group();
  root.name = "crowd";
  const mat = crowdMaterial(tex), hullMat = crowdHullMaterial(tex);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.name = "crowd:folk";
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.userData.noOutline = true; mesh.raycast = () => {};
  root.add(mesh);
  // brooms: baked into the shared folk mesh for figures posted to sweep (aPart 6), shown while f.broom (state row 3, y). broomMesh only records what is drawn.
  const broomMesh = { name: "crowd:brooms", count: 0, visible: false };
  const sweepers = new Set((data.figures || []).filter((f) => f.post && f.post[3] === "sweep").map((f) => f.id));
  const broomIds = []; // reused every frame (no allocation)
  function writeBrooms() {
    if (sweepers.size === 0) return;
    broomIds.length = 0;
    for (const f of sim.figures) if (f.broom && !f.hidden && sweepers.has(f.id) && f.tiers.includes(st.tier)) broomIds.push(f.id);
    broomMesh.count = broomIds.length;
    broomMesh.visible = broomIds.length > 0;
  }
  const st = { tier, enabled: true, count: 0, px: null, pz: null, vx: 0, vz: 0 };
  let hull = null;

  function writeState() {
    for (const f of sim.figures) {
      const i = f.idx, o = (r) => (r * width + i) * 4;
      buf[o(0)] = f.x; buf[o(0) + 1] = f.y; buf[o(0) + 2] = f.z; buf[o(0) + 3] = f.yaw;
      buf[o(1)] = f.phase; buf[o(1) + 1] = f.legAmp; buf[o(1) + 2] = f.headYaw; buf[o(1) + 3] = f.bend;
      buf[o(2)] = f.armAmp; buf[o(2) + 1] = f.hidden ? 0 : 1; buf[o(2) + 2] = f.lean; buf[o(2) + 3] = f.raise;
      buf[o(3)] = f.armSync; buf[o(3) + 1] = f.broom && sweepers.has(f.id) ? 1 : 0;
    }
    tex.needsUpdate = true;
    writeBrooms();
  }

  // ---- P3-06: talkable and held figures. hold(id) stops a figure for TALK, release(id) lets it walk on from where it stood ----
  let namedRev = 0; // bumps when named figures are added (nametags and the map rebuild their lists)
  const talk = new Map(); // figure id -> {name, char}
  const held = new Set();
  const byId = new Map(sim.figures.map((f) => [f.id, f]));

  const nodePts = data.graph.nodes.map((n) => [n.x, n.z]);
  const extent = (list) => nodePts.concat(list.flatMap((f) => (f.route ? [[f.x, f.z], f.route.a, f.route.b] : [[f.x, f.z]])));

  // ---- folk as soft dynamic colliders: the player cannot walk through people ----
  const PERSON = 0.3; // m, collider radius (the player's 0.4 gives 0.7 m between centres)
  const live = new Set(), want = new Set(); // want is reused every frame (no per-frame allocation)
  function syncColliders(visible) {
    const col = app && app.controls && app.controls.collision;
    if (!col || typeof col.addDynamic !== "function") return;
    want.clear();
    for (let i = 0; i < visible.length; i++) {
      const f = visible[i];
      if (f.hidden || f.far) continue; // far figures (not stepped) are not colliders either
      const id = "folk:" + f.id, shape = { kind: "circle", cx: f.x, cz: f.z, r: PERSON, top: 1.8 };
      want.add(id);
      if (live.has(id)) col.update(id, shape); else { col.addDynamic(id, shape); live.add(id); }
    }
    for (const id of live) if (!want.has(id)) { col.remove(id); live.delete(id); } // deleting from a Set while iterating it is safe
  }
  let tierList = []; // figures present at the current tier, rebuilt by setTier
  const inTier = () => tierList;

  // ---- P3-07: named (show) figures share the folk mesh and hull (no extra draw calls) and are in every tier, so setTier keeps them ----
  /** Place the cast ([{id, name, look, anchor, face, route:[[x,z],[x,z]], speed}]) and make each talkable. Returns the ids placed. */
  const namedList = [];
  const folkTagged = sim.figures.filter((f) => f.kind === "folk" && f.name);
  function addNamed(list, opts = {}) {
    const ids = [];
    const canTalk = opts.talk || (() => true); // cast27: figures without a dialogue script stand there but are not talkable
    if (!st.enabled) return ids; // ?crowd=0: no sim, no named figures
    for (const c of list || []) {
      if (!c || byId.has(c.id) || sim.figures.length >= width) continue;
      const fig = sim.addFigure({ id: c.id, kind: "named", look: c.look, name: c.name, tiers: c.tiers || ["low", "medium", "high"], react: "head", speed: c.speed || 1,
        ...(c.route ? { route: c.route } : { post: [c.anchor[0], c.anchor[1], c.face || 0, "idle"] }) });
      byId.set(fig.id, fig); namedList.push(fig);
      fig.season = c.season === "S2" ? "S2" : "S1"; fig.role = c.role || ""; fig.ep = c.ep || "";
      if (canTalk(c)) talk.set(fig.id, { name: c.name || c.id, char: c.id });
      ids.push(fig.id);
    }
    namedRev++;
    setTier(st.tier);
    writeState();
    return ids;
  }

  function setTier(name) {
    st.tier = name;
    const list = sim.figures.filter((f) => (f.kind === "folk" || f.kind === "named") && f.tiers.includes(name));
    const old = mesh.geometry;
    mesh.geometry = buildCrowdGeometry(list.map((f) => ({ idx: f.idx, look: FOLK_SHOW_LOOK[f.id] || f.look, broom: sweepers.has(f.id) })), extent(list)) || new THREE.BufferGeometry();
    old.dispose();
    st.count = list.filter((f) => f.kind === "folk").length; // stats().folk counts townsfolk only
    if (!hull && mesh.geometry.getAttribute("smoothN")) { hull = addHull(mesh); hull.material = hullMat; }
    if (hull) { hull.geometry = mesh.geometry; hull.visible = name !== "low"; }
    mesh.visible = list.length > 0;
    tierList = list;
    syncColliders(inTier());
  }

  writeState();
  setTier(tier);

  const api = {
    root, sim, mesh, broomMesh,
    /** Ids of the figures drawn with a broom this frame (read-only, for tests). */
    brooms: () => broomIds.slice(),
    _broomArray: () => broomIds, // tests: same instance every frame
    wallCount: walls.length,
    get enabled() { return st.enabled; },
    get tier() { return st.tier; },
    /** One sim step. `player` {x,z} (vx,vz derived here when absent). WALK only. */
    update(dt, player) {
      hookUp();
      if (!st.enabled || dt <= 0) return;
      const mode = app.mode && app.mode.current;
      if (mode && mode !== "WALK") return;
      let vx = 0, vz = 0;
      if (player) {
        if (st.px !== null) { vx = (player.x - st.px) / dt; vz = (player.z - st.pz) / dt; if (Math.hypot(vx, vz) > MAX_PLAYER_SPEED) vx = vz = 0; }
        st.px = player.x; st.pz = player.z;
      }
      sim.step(dt, player ? { x: player.x, z: player.z, vx, vz } : undefined);
      writeState();
      syncColliders(inTier());
    },
    setTier,
    addNamed,
    /** Revision counter of the named list (changes when addNamed adds figures). */
    get namedRev() { return namedRev; },
    /** The live named figures (sim objects: x, y, z, yaw, name, season, role, far). Read-only, no allocation: the same array every call. */
    namedFigures: () => namedList,
    /** Sweetwater folk that are show characters (town.json gives them a name "Name · S1E#"): nametags only, no pins, not talkable. */
    taggedFolk: () => folkTagged,
    /** P3-06: mark a figure as someone you can talk to ({name, char} = display name and dialogue id). Returns false for an unknown id. */
    setTalkable(id, info) { if (!byId.has(id)) return false; if (info) talk.set(id, { name: String(info.name || id), char: String(info.char || id) }); else talk.delete(id); return true; },
    /** Live talkables present at this tier: [{id, name, char, x, z}] (positions follow the walking figure). */
    talkables() {
      const out = [];
      if (!st.enabled) return out;
      for (const [id, info] of talk) {
        const f = byId.get(id);
        if (!f || f.hidden || !f.tiers.includes(st.tier)) continue;
        out.push({ id, name: info.name, char: info.char, x: f.x, z: f.z });
      }
      return out;
    },
    /** Stop a figure where it stands (it then turns to the player through holdTick). */
    hold(id) {
      const f = byId.get(id);
      if (!f) return false;
      held.add(id);
      f.sp = 0; f.vx = 0; f.vz = 0; f.held = true;
      return true;
    },
    release(id) { const f = byId.get(id); if (f) f.held = false; return held.delete(id); },
    held: () => [...held],
    holdTick(dt, player) { if (held.size) api.holdUpdate(dt, player, [...held]); },
    /** TALK: held figures (ids) stop and face `player`; any mode, the sim stays paused. */
    holdUpdate(dt, player, ids) {
      if (!st.enabled || !player || !ids || dt <= 0) return;
      const k = Math.min(1, dt * 5);
      for (const f of sim.figures) {
        if (!ids.includes(f.id)) continue;
        const want = Math.atan2(player.x - f.x, player.z - f.z);
        f.yaw += Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)) * k;
        f.headYaw -= f.headYaw * k;
        f.legAmp -= f.legAmp * k; f.armAmp -= f.armAmp * k;
      }
      writeState();
    },
    setEnabled(on) { // ?crowd=0: out of the scene and out of the loop (perf diffs)
      st.enabled = !!on;
      if (!on) syncColliders([]);
      if (!on && root.parent) root.parent.remove(root);
    },
    signal: (name, detail) => sim.signal(name, detail),
    /** Figures present at the current tier (read-only hook data). */
    /** Townsfolk present at the current tier (the named cast is listed by named(): t33 pins this list to the folk counts). */
    state: () => sim.state().filter((_, i) => sim.figures[i].kind === "folk" && sim.figures[i].tiers.includes(st.tier)),
    /** The named cast present at this tier, same shape as state() (hook "crowd.named", read-only, for tests). */
    named: () => (st.enabled ? sim.state().filter((_, i) => sim.figures[i].kind === "named" && sim.figures[i].tiers.includes(st.tier)) : []),
    stats: () => ({ tier: st.tier, folk: st.count, calls: !st.enabled || !mesh.visible ? 0 : hull && hull.visible ? 2 : 1, tris: mesh.geometry.getAttribute("position") ? mesh.geometry.getAttribute("position").count / 3 : 0 }),
  };
  return api;
}
