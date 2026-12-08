// js/world/town.js (WP4a): builds the night town from layout.js. Pinned signature (master 3.2):
//   app.world = await initWorld(app) -> {targets, setVisited(id), setRig(name), update(dt), pause(), resume(), setTier(t)}
// World = ground + road, merged vertex-colour chunks (4 quadrants + hosts + props), one windowGlow mesh,
// one lantern-pool InstancedMesh, sky/stars/moon, the polar terrain (p2-03: replaces the flat plane and the mesas), the light rig, and invisible footprint proxies (conv. 22).
// WP5 dressing: signs (one atlas, one mesh) from style/signs.js, props from props.js, hosts from hosts.js, pools from pools.js.
// world.signs = mount points; world.signMesh / signAtlas = the drawn signs; world.hostParts = per-host info.
import * as THREE from "three";
import { makeBuilding } from "./buildings.js";
import { makeHost } from "./hosts.js";
import { buildProps } from "./props.js";
import { makePools, poolColor, GROUND_POOL_Y } from "./pools.js";
import { createSigns, placedExtraSigns } from "../style/signs.js";
import { mergeChunk, mergeGlow, chunkKey } from "./merge.js";
import { addHull } from "../style/outline.js";
import { toon, PAL } from "../style/materials.js";
import { setupLighting, TIERS } from "../style/lighting.js";
import { makeSky, makeStars, makeMoon } from "../style/sky.js";
import { buildBiome } from "./biome.js";
import { createCrowd } from "./crowd.js";

/** Street colour on the day rig (landing / map): a little lighter than the day desert (biome-data TERRAIN.desert). */
export const DAY_STREET = 0x7d5a47;

export async function initWorld(app) {
  const { scene, renderer } = app.three;
  const L = app.layout;
  const caps = (typeof window !== "undefined" && window.LOGAN_CAPS) || {};
  const state = { tier: TIERS[caps.startTier] ? caps.startTier : "high", rig: "night", look: "night", paused: false };
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;

  if (renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    if (renderer.shadowMap) { renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; }
  }

  const root = new THREE.Group();
  root.name = "town";
  scene.add(root);

  const light = setupLighting(scene, state.tier, { center: [0, 0, 23] });

  // ---- sky (follows the camera) ----
  const skyGroup = new THREE.Group();
  skyGroup.name = "sky-rig";
  const sky = makeSky(), stars = makeStars(), moon = makeMoon();
  const follow = function (_r, _s, cam) { // sky objects ride with the camera (plus their own offset, e.g. the moon)
    this.position.copy(cam.position).add(this.userData.base);
    this.updateMatrixWorld();
  };
  for (const o of [sky, stars, moon]) { o.userData.base = o === moon ? moon.position.clone() : new THREE.Vector3(); o.onBeforeRender = follow; skyGroup.add(o); }
  const moonHome = moon.position.clone();
  root.add(skyGroup);

  // ---- ground, road, plaza ----
  const b = L.town, st = L.street; // L.town: the walled town box (L.bounds is its alias; the player limit is L.limit)
  const biome = buildBiome({ tier: state.tier }); // terrain ("ground"), fog-free silhouettes and glows: 3 draw objects
  const terrain = biome.terrain, ground = biome.group;
  const road = new THREE.Mesh(new THREE.PlaneGeometry(st.x[1] - st.x[0], st.z_from - st.z_to).rotateX(-Math.PI / 2), toon(PAL.road));
  road.name = "road"; road.position.set((st.x[0] + st.x[1]) / 2, 0.02, (st.z_from + st.z_to) / 2); road.receiveShadow = true; road.userData.noOutline = true;
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(L.plate.plazaR, 40).rotateX(-Math.PI / 2), toon(PAL.road));
  plaza.name = "plaza"; plaza.position.set(L.plate.plazaCenter[0], 0.025, L.plate.plazaCenter[1]); plaza.receiveShadow = true; plaza.userData.noOutline = true;
  root.add(ground, road, plaza);
  // Day rig (landing / map): the street turns to sun-bleached dirt and the plaza disc is left out. Half hidden by the
  // church, the disc read as a dome-shaped blob beside it on the landing view (glitch issue 3), dark or light.
  const streetMat = { night: toon(PAL.road), day: toon(DAY_STREET) };
  // z-fight fix (glitch issue 1): the day street sits 0.02 above the terrain and striped on the landing; pull it toward
  // the camera in depth instead of lifting it (the night walk view stays untouched).
  streetMat.day.polygonOffset = true; streetMat.day.polygonOffsetFactor = -4; streetMat.day.polygonOffsetUnits = -4;
  void b;

  // ---- buildings, hosts, props -> chunks ----
  const buckets = new Map(); // chunk name -> parts[]
  const put = (key, parts) => { if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(...parts); };
  const glowParts = [];
  const poolList = [];
  const poolIndex = new Map(); // place id -> pool instance
  const doors = []; // open door positions for the door PointLight
  const signs = new Map();
  const targets = [];
  const hostInfo = new Map();
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const proxyGroup = new THREE.Group();
  proxyGroup.name = "proxies";
  const addPool = (id, p, r, y) => { if (id) poolIndex.set(id, poolList.length); poolList.push({ x: p.x, z: p.z, r, y }); };

  for (const p of L.places()) {
    let proxyGeo;
    if (p.kind === "host") {
      const h = makeHost(p);
      put("hosts", h.solid); glowParts.push(...h.glow);
      addPool(p.id, h.pool, 2.4, GROUND_POOL_Y);
      hostInfo.set(p.id, { stem: h.stem, yaw: h.yaw });
      proxyGeo = new THREE.CylinderGeometry(p.r, p.r, p.h, 8).translate(0, p.h / 2, 0);
    } else {
      const bd = makeBuilding(p);
      // The church shares the quadrant material, outline and shadow settings.
      // Batch it with that quadrant to leave room for deck light spill within the mesh budget.
      put(chunkKey(p.x, p.z), bd.solid);
      glowParts.push(...bd.glow);
      signs.set(p.id, bd.sign);
      if (bd.open && bd.pool) addPool(p.id, bd.pool, p.variant === "arch" ? 4.5 : 3.6);
      if (bd.open && bd.door) doors.push({ id: p.id, ...bd.door });
      if (p.variant === "arch") { // two posts + lintel as ONE proxy, so the open span is not a target
        const pg = (w, h, d, x, y) => new THREE.BoxGeometry(w, h, d).translate(x, y, 0);
        const parts = [pg(1.5, p.h, p.d, -6.25, p.h / 2), pg(1.5, p.h, p.d, 6.25, p.h / 2), pg(p.w, 1.2, p.d, 0, p.h - 0.6)];
        proxyGeo = parts[0].clone(); // merged below without an import: concatenate by hand
        const pos = [], idx = [];
        let off = 0;
        for (const g of parts) { const a = g.getAttribute("position"); for (let i = 0; i < a.count; i++) pos.push(a.getX(i), a.getY(i), a.getZ(i)); for (const i of g.index.array) idx.push(i + off); off += a.count; }
        proxyGeo = new THREE.BufferGeometry();
        proxyGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        proxyGeo.setIndex(idx);
      } else {
        proxyGeo = new THREE.BoxGeometry(p.w, p.h, p.d).translate(0, p.h / 2, 0);
      }
    }
    const proxy = new THREE.Mesh(proxyGeo, proxyMat);
    proxy.position.set(p.x, 0, p.z);
    proxy.rotation.y = p.rot;
    proxy.name = "proxy:" + p.id;
    proxy.userData.placeId = p.id;
    proxy.userData.proxy = true;
    proxyGroup.add(proxy);
    targets.push(proxy);
  }
  root.add(proxyGroup);

  const props = buildProps(L);
  put("props", props.solid); glowParts.push(...props.glow);
  for (const pl of props.pools) addPool(null, pl, pl.r, GROUND_POOL_Y);

  const chunks = [];
  for (const [key, parts] of buckets) {
    const outline = key !== "props";
    const mesh = mergeChunk(parts, { name: "chunk:" + key, outline });
    if (key === "hosts") mesh.castShadow = false; // hosts get no cast shadow (07 decision 6)
    if (key === "props") mesh.userData.noOutline = true;
    if (outline) addHull(mesh);
    root.add(mesh);
    chunks.push(mesh);
  }
  const windowGlow = mergeGlow(glowParts);
  if (windowGlow) root.add(windowGlow);
  const decks = L.places().filter((p) => p.kind !== "host" && p.variant !== "arch" && p.variant !== "church")
    .map((p) => ({ x: p.x, z: p.z, rot: p.rot, w: p.w + 0.6, z0: p.d / 2, z1: p.d / 2 + 2.8 }));
  const pools = makePools(poolList, decks);
  root.add(pools);
  const signSet = createSigns({ places: L.places(), mounts: signs, renderer, extra: placedExtraSigns(L.props()) }); // + SWEETWATER depot, Mariposa board
  if (signSet) root.add(signSet.mesh);

  // ---- crowd (p2-02): townsfolk, one merged mesh posed on the GPU; sim runs in WALK only ----
  const crowd = createCrowd(app, L, state.tier);
  root.add(crowd.root);

  // ---- visited ----
  const visited = new Set();
  const dim = poolColor(true);
  function setVisited(id) {
    visited.add(id);
    const i = poolIndex.get(id);
    if (i === undefined) return;
    pools.setColorAt(i, dim);
    pools.userData.setDeckColor?.(i, dim);
    pools.instanceColor.needsUpdate = true;
  }
  if (app.store && typeof app.store.visited === "function") for (const id of app.store.visited()) if (L.has(id)) setVisited(id);

  // ---- registered modules (P3-02): lazy packages (train, ambient, chunks, landmarks) plug in without editing this file ----
  // register({update(dt, ctx), setTier, setRig, meshes, runIn = ["WALK"]}) -> unregister(). update runs only in the modes in runIn
  // (RIDE: only modules that list it); pause() freezes all. A module joins at the current tier and rig; a throw is logged only.
  const modules = [];
  function register(mod) {
    if (!mod || typeof mod !== "object") throw new TypeError("world.register: module must be an object");
    const entry = { mod, runIn: Array.isArray(mod.runIn) ? mod.runIn.slice() : ["WALK"] };
    modules.push(entry);
    for (const m of mod.meshes || []) root.add(m);
    callModules((m) => { if (m === mod) { if (typeof m.setTier === "function") m.setTier(state.tier); if (typeof m.setRig === "function") m.setRig(state.rig); } });
    return () => {
      const i = modules.indexOf(entry);
      if (i < 0) return false;
      modules.splice(i, 1);
      for (const m of mod.meshes || []) root.remove(m);
      return true;
    };
  }
  const callModules = (fn) => { for (const { mod } of modules.slice()) { try { fn(mod); } catch (err) { console.error("world.register: module threw", err); } } };

  // ---- tier / rig ----
  const needShadowRender = () => { if (renderer && renderer.shadowMap) renderer.shadowMap.needsUpdate = true; };
  function setTier(name) {
    const t = TIERS[name] ? name : "high";
    state.tier = t;
    biome.setTier(t);
    crowd.setTier(t);
    callModules((m) => { if (typeof m.setTier === "function") m.setTier(t); });
    light.applyTier(t);
    if (renderer && renderer.shadowMap) renderer.shadowMap.enabled = TIERS[t].shadow > 0; // pixel ratio / fog far: WP13 + lighting.js
    needShadowRender();
  }
  function setRig(name) {
    state.rig = name === "day" ? "day" : "night";
    state.look = name === "landing" ? "landing" : state.rig; // landing = night rig + landing fog/hemi (lighting.js)
    light.setRig(state.look);
    const night = state.rig === "night";
    sky.setRig(state.look === "landing" ? "landing" : state.rig);
    stars.visible = moon.visible = night;
    moon.scale.setScalar(state.look === "landing" ? 2.4 : 1); // cover moon: big, high and centred above the street
    if (state.look === "landing") moon.userData.base.set(0, 216, -280); else moon.userData.base.copy(moonHome);
    if (windowGlow) windowGlow.visible = night;
    pools.visible = night;
    road.material = streetMat[state.rig];
    for (const c of chunks) { // chunks with day colours (sign caps): re-point `color`, no material change
      const g = c.geometry;
      if (g.getAttribute("colorDay")) g.setAttribute("color", g.getAttribute(night ? "colorNight" : "colorDay"));
    }
    plaza.visible = night;
    biome.setRig(state.rig);
    callModules((m) => { if (typeof m.setRig === "function") m.setRig(state.rig); });
    needShadowRender();
  }
  setRig("night");
  setTier(state.tier);

  const playerPos = new THREE.Vector3();
  const world = {
    targets,
    root, chunks, crowd, windowGlow, pools, proxies: proxyGroup, sky: skyGroup, biome, terrain, surfaceAt: biome.surfaceAt, light,
    signs, // place id -> {x,y,z,w,h,yaw} mount point for WP5's sign atlas
    signMesh: signSet ? signSet.mesh : null,
    signAtlas: signSet ? { texture: signSet.texture, signs: signSet.signs, cells: signSet.cells } : null,
    hostParts: hostInfo,
    propCounts: props.counts,
    doors,
    get tier() { return state.tier; },
    get rig() { return state.rig; },
    get look() { return state.look; },
    get buildMs() { return state.buildMs; },
    poolColor(id) { const i = poolIndex.get(id); if (i === undefined) return null; const c = new THREE.Color(); pools.getColorAt(i, c); return c; },
    setVisited, setRig, setTier, register,
    modules: () => modules.map((e) => ({ runIn: e.runIn.slice() })),
    update(dt) {
      if (state.paused) return;
      const cam = app.three.camera;
      if (cam) { playerPos.copy(cam.position); light.update(playerPos, doors); }
      const pose = app.controls && app.controls.pose ? app.controls.pose() : cam ? cam.position : null; // the camera lags one frame behind the pose
      if (pose) crowd.update(dt, { x: pose.x, z: pose.z });
      if (modules.length) {
        const mode = (app.mode && app.mode.current) || "WALK";
        const ctx = { mode, pose, camera: cam };
        for (const e of modules.slice()) {
          if (typeof e.mod.update !== "function" || !e.runIn.includes(mode)) continue;
          try { e.mod.update(dt, ctx); } catch (err) { console.error("world.register: module threw", err); }
        }
      }
    },
    pause() { state.paused = true; },
    resume() { state.paused = false; },
    onMode(next, prev) { void next; void prev; },
  };
  state.buildMs = (typeof performance !== "undefined" ? performance.now() : 0) - t0;
  if (typeof performance !== "undefined" && performance.measure) {
    try { performance.measure("world-build", { start: t0, end: t0 + state.buildMs }); } catch { /* ignore */ }
  }
  return world;
}
