// js/hooks.js: test/observability hooks (master conv. 19).
//   ?obs=1  read-only window.__logan {ready, mode, places(), pose(), state(), screenPos(id), stats()} and window.__music()
//   ?test=1 = obs + fixed seed + fixed timestep (the loop never advances time by itself; use step(dt)) + no audio
//             + mutators step(dt), setPose(pose), teleport(id), requestMode(name, args)
//   ?biome=0 (p2-03 R3c, review item 8) leaves the far park out of the scene (silhouettes and fire glows; the terrain stays
//             as the ground) so perf tests can diff against it. Read-only obs adds biome() -> {enabled, rig, tier, counts,
//             names, screenPos(name)}; state().door passes the door trigger's state through from interact.
//   ?crowd=0 (p2-02) leaves the townsfolk out (no mesh, no sim) for perf diffs. Read-only obs adds crowd() -> sim.state()
//             (figures {id,kind,look,x,y,z,yaw,action,visible,headYaw}); test only: crowdSignal(name, detail) -> sim.signal.
//   ?perf=1 is WP13's (__perf), not here.
// P3-02: app.hooks.register(name, fn) (always present); __logan.ext(name) reads it at call time, so lazy modules work after the freeze
//   and exposePerf's copy. state() adds promptKind and talk / ride (hooks "talk.state" / "ride.state", else null).
import * as THREE from "three";
import { BUTTES, NEAR_MESAS, LANDMARKS, CROSSINGS } from "./world/biome-data.js";
import { extraSigns, fitMount } from "./style/signs.js";

export function parseFlags(search) {
  const q = new URLSearchParams(search);
  const test = q.get("test") === "1";
  return { test, obs: test || q.get("obs") === "1", force3d: q.get("force3d") === "1", view: q.get("view"), biome: q.get("biome") !== "0", crowd: q.get("crowd") !== "0" };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Name -> fn registry for modules that load after first-frame. */
export function createHookRegistry() {
  const map = new Map();
  return {
    register(name, fn) {
      if (typeof name !== "string" || !name || typeof fn !== "function") throw new TypeError("hooks.register(name, fn)");
      map.set(name, fn);
      return () => { if (map.get(name) === fn) map.delete(name); };
    },
    get: (name) => map.get(name) || null,
    names: () => [...map.keys()],
  };
}

/** Returns {setReady(), flags}. Installs nothing unless obs or test is on. */
export function installHooks(app, flags, win = window) {
  let ready = false;
  const registry = app.hooks || (app.hooks = createHookRegistry());
  const api = { setReady() { ready = true; }, flags };
  const biome = app.world && app.world.biome;
  if (flags.biome === false && biome) for (const o of [biome.silhouettes, biome.glows]) if (o && o.parent) o.parent.remove(o);
  if (flags.crowd === false && app.world && app.world.crowd) app.world.crowd.setEnabled(false);
  if (!flags.obs) return api;
  const v = new THREE.Vector3();
  const places = () => app.layout.places().map((p) => ({
    id: p.id, kind: p.kind, label: p.label, sub: p.sub, build: p.build, variant: p.variant, status: p.status, href: p.href,
    x: p.x, z: p.z, rot: p.rot, w: p.w, d: p.d, h: p.h, approach: { ...p.approach },
  }));
  const project = (x, y, z) => {
    const { camera, renderer } = app.three;
    camera.updateMatrixWorld();
    v.set(x, y, z).project(camera);
    const r = renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, visible: v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 };
  };
  /** Named biome points: {base:[x,y,z], top:[x,y,z]}. Buttes and mesas by id, camp0..2, ranch, maze-hill, trestle, cabin-e/w, station, track-stop, track:<m past the stop>. */
  function biomePoints(name) {
    const at = (x, z, h = 0) => ({ base: [x, biome.surfaceAt(x, z), z], top: [x, biome.surfaceAt(x, z) + h, z] });
    const rock = [...BUTTES, ...NEAR_MESAS].find((b) => b.id === name);
    if (rock) return at(rock.x, rock.z, rock.h);
    const fire = /^camp([0-2])$/.exec(name);
    if (fire) { const f = biome.anchors.campFires[Number(fire[1])]; return { base: [f.x, f.y, f.z], top: [f.x, f.y, f.z] }; }
    if (name === "ranch") { const h = LANDMARKS.ranch.house; return at(h.x, h.z, h.h); }
    if (name === "maze-hill") { const m = LANDMARKS.mazeHill; return at(m.x, m.z, m.h); }
    if (name === "trestle") { const t = CROSSINGS.trestle; return at(t.x, t.z, 6); }
    const ts = /^track:(-?\d+(?:\.\d+)?)$/.exec(name); // track:<metres past the stop>
    if (ts) { const s = biome.track.sample(biome.track.stopS + Number(ts[1])); return { base: [s.x, s.y, s.z], top: [s.x, s.y + 0.5, s.z] }; }
    const cabin = LANDMARKS.cabins.find((c) => c.id === name);
    if (cabin) return at(cabin.x, cabin.z, 4);
    if (name === "track-stop") { const s = biome.track.sample(biome.track.stopS); return { base: [s.x, s.y, s.z], top: [s.x, s.y + 4, s.z] }; }
    if (name === "station") { const st = app.layout.props().find((p) => p.type === "station"); return st ? at(st.x, st.z, st.h) : null; }
    return null;
  }
  const biomeNames = () => [...BUTTES, ...NEAR_MESAS].map((b) => b.id).concat(["camp0", "camp1", "camp2", "ranch", "maze-hill", "trestle", "cabin-e", "cabin-w", "station", "track-stop"]);
  /** {x,y,visible} of the point's middle, plus base and top. null for an unknown name. */
  function biomeScreenPos(name) {
    const p = biomePoints(name);
    if (!p) return null;
    const mid = p.base.map((b, k) => (b + p.top[k]) / 2);
    return { ...project(...mid), base: project(...p.base), top: project(...p.top) };
  }
  const hooks = {
    get ready() { return ready; },
    get mode() { return app.mode.current; },
    places,
    pose: () => app.controls.pose(),
    state: () => {
      const i = app.interact && app.interact.state ? app.interact.state() : { prompt: null, readerOpen: false, visited: app.store.visited(), loop: 1 };
      const sum = (name) => { const f = registry.get(name); return f ? f() : null; };
      return { mode: app.mode.current, test: flags.test, prompt: i.prompt, promptKind: app.interact && typeof app.interact.promptKind === "function" ? app.interact.promptKind() : null, readerOpen: i.readerOpen, visited: i.visited, loop: i.loop, tier: (win.LOGAN_CAPS || {}).startTier || null, door: i.door ?? null, talk: sum("talk.state"), ride: sum("ride.state") };
    },
    ext: (name) => registry.get(name),
    biome: () => {
      if (!biome) return null;
      return {
        enabled: !!biome.silhouettes.parent, rig: biome.rig, tier: biome.tier, counts: biome.stats(), names: biomeNames(),
        screenPos: (name) => biomeScreenPos(name),
      };
    },
    crowd: () => (app.world && app.world.crowd ? app.world.crowd.state() : []),
    screenPos(id) {
      const p = app.layout.place(id);
      const { camera, renderer } = app.three;
      camera.updateMatrixWorld();
      v.set(p.x, p.h / 2, p.z).project(camera);
      const r = renderer.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, visible: v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 };
    },
    /** Any world point on screen through the camera of the next frame: {x, y, visible} (CSS px). */
    project: (x, y, z) => project(x, y, z),
    /** The moon disc on screen: {x, y, r (px, approx.), visible, shown} (shown = drawn on this rig). null without a moon. */
    moonScreenPos() {
      const moon = app.three.scene.getObjectByName("moon");
      if (!moon) return null;
      const { camera } = app.three;
      const c = moon.userData.base ? camera.position.clone().add(moon.userData.base) : moon.getWorldPosition(new THREE.Vector3());
      const radius = moon.geometry && moon.geometry.parameters ? moon.geometry.parameters.radius : 9;
      const p = project(c.x, c.y, c.z), q = project(c.x, c.y + radius, c.z);
      return { ...p, r: Math.hypot(q.x - p.x, q.y - p.y), shown: moon.visible };
    },
    /** Non-place signs (depot, boards): [{id, line1, quads, mounts: [{x,y,z,yaw, center, corners: [4 screen points]}]}]; quads = sign mesh quads drawn. */
    signs() {
      const mesh = app.three.scene.getObjectByName("signs");
      const quads = mesh && mesh.parent ? mesh.geometry.index.count / 6 : 0;
      return extraSigns(app.layout.props()).map((sg) => ({
        id: sg.id, line1: sg.line1, quads,
        mounts: sg.mounts.map((m0) => {
          const m = fitMount(m0), sn = Math.sin(m.yaw || 0), cs = Math.cos(m.yaw || 0);
          const at = (lx, ly) => project(m.x + lx * cs, m.y + ly, m.z - lx * sn);
          return { x: m.x, y: m.y, z: m.z, yaw: m.yaw, w: m.w, h: m.h, center: at(0, 0), corners: [at(-m.w / 2, -m.h / 2), at(m.w / 2, -m.h / 2), at(m.w / 2, m.h / 2), at(-m.w / 2, m.h / 2)] };
        }),
      }));
    },
    stats() {
      const i = app.three.renderer.info;
      return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures };
    },
  };
  if (flags.test) {
    Math.random = mulberry32(1337);
    hooks.step = (dt) => { app.tick(dt); };
    hooks.setPose = (pose) => app.controls.setPose(pose);
    hooks.teleport = (id) => app.controls.setPose(app.layout.approach(id));
    hooks.crowdSignal = (name, detail) => { if (app.world && app.world.crowd) app.world.crowd.signal(name, detail); };
    hooks.requestMode = (name, args) => app.mode.request(name, args); // test only: the same legal-transition check as the app
  }
  Object.defineProperty(win, "__logan", { value: Object.freeze(hooks), configurable: true });
  Object.defineProperty(win, "__music", { value: () => (app.sound && app.sound.status ? app.sound.status() : null), configurable: true });
  return api;
}
