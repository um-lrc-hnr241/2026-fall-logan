// js/main.js: builds `app`, runs the master 3.2 init sequence, drives the render loop. The mode machine is js/mode.js (WP12a).
// WP16 stamps index.html. Nothing else edits this file.
import * as THREE from "three";
import { createBus } from "./bus.js";
import { createStore } from "./store.js";
import { createMode } from "./mode.js";
import { createLayout } from "./world/layout.js";
import { createCameraRig } from "./controls/index.js";
import { initApp } from "./app.js";
import { CAMERA_FAR } from "./world/biome-data.js";
import { installHooks, parseFlags } from "./hooks.js";
import { pickTier, pixelRatio, applyTier, createProbe, exposePerf } from "./perf/tiers.js";

const progressEl = document.getElementById("progress");
const setProgress = (f) => progressEl && progressEl.style.setProperty("--p", String(Math.round(f * 100)) + "%");
// One-line note with an archive link (plan 07: 15 s "Taking a while", Low still > 50 ms "struggling"). Never redirects.
function note(id, text) {
  if (document.getElementById(id)) return;
  const d = document.createElement("div");
  d.id = id;
  d.setAttribute("role", "status");
  d.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:50;padding:8px 12px;background:#1d1712e6;color:#f3e6cc;font:14px system-ui,sans-serif;border-radius:6px";
  d.innerHTML = text + ': <a href="archive/index.html?why=slow" style="color:#ffd98a">open the archive</a> <button type="button" aria-label="Dismiss" style="margin-left:8px;background:none;border:0;color:inherit;cursor:pointer">x</button>';
  d.querySelector("button").onclick = () => d.remove();
  document.body.appendChild(d);
}

async function getJSON(url, fallback) {
  try {
    const r = await fetch(url, { cache: "no-cache" });
    return r.ok ? await r.json() : fallback;
  } catch {
    return fallback;
  }
}

async function boot() {
  // gate.js already redirected phones / no-WebGL machines; do not start a second renderer on the way out.
  if (window.LOGAN_CAPS && window.LOGAN_CAPS.route) return;
  const flags = parseFlags(location.search);
  const caps = window.LOGAN_CAPS || (window.LOGAN_CAPS = {});
  let stored = null;
  try { stored = localStorage.getItem("logan3d.quality"); } catch { /* private mode */ }
  const pick = pickTier(location.search, caps, stored);
  caps.startTier = pick.tier; // town.js builds the world at this tier, so an override never builds twice
  const dpr = window.devicePixelRatio || 1;
  const slowTimer = flags.test ? 0 : setTimeout(() => note("slow-load", "Taking a while"), 15000);
  setProgress(0.1);

  const townRes = await fetch("data/town.json", { cache: "no-cache" }); // revalidate: Pages max-age=600 kept old town data
  if (!townRes.ok) throw new Error("data/town.json: HTTP " + townRes.status);
  const town = await townRes.json();
  const [quotes, manifest] = await Promise.all([getJSON("data/quotes.json", {}), getJSON("archive/manifest.json", [])]);
  setProgress(0.3);

  const canvas = document.getElementById("view");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: pick.tier !== "low" }); // MSAA follows the start tier
  renderer.setPixelRatio(pixelRatio(pick.tier, dpr));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, CAMERA_FAR);

  const layout = createLayout(town);
  const app = {
    three: { renderer, scene, camera, canvas },
    layout,
    data: { town, quotes, manifest },
    bus: createBus(),
    store: createStore(),
    world: null, controls: null, interact: null, map: null, sound: null, entry: null, hud: null,
    mode: null,
    cameraRig: null,
  };
  app.cameraRig = createCameraRig(app); // P3-01 seam: setOverride(fn) takes the camera (ride, cutscenes)
  app.mode = createMode(app);
  await initApp(app);
  app.mode.init(); // opening rig: day for LANDING
  setProgress(0.8);

  // Camera: first person from controls.pose() once WALK exists; until then an overview of the town (WP1 only).
  const overview = () => {
    camera.position.set(0, 105, 125);
    camera.lookAt(0, 0, 35);
  };
  const applyCamera = () => {
    if (flags.view === "top") { camera.position.set(0, 190, 40); camera.up.set(0, 0, -1); camera.lookAt(0, 0, 40); return; }
    if (app.mode.overview()) return overview();
    const o = app.cameraRig.frame(); // an override (train seat) supplies position and yaw/pitch itself
    if (o) { camera.position.set(o.x, o.y, o.z); camera.rotation.set(o.pitch || 0, o.yaw || 0, 0, "YXZ"); return; }
    const p = app.controls.pose();
    camera.position.set(p.x, app.controls.cameraY(), p.z); // feet height + eye height (jump, decks)
    camera.rotation.set(p.pitch || 0, p.yaw, 0, "YXZ");
  };
  const render = () => { applyCamera(); renderer.render(scene, camera); };
  const chunkAt = () => { app.chunks.group.visible = app.mode.current !== "MAP"; /* the diorama map shows the plate, not the land */ const p = app.controls.pose(); app.chunks.update(p.x, p.z, app.world.tier || pick.tier, app.mode.overview() ? "overview" : "walk"); };
  app.tick = (dt) => {
    app.mode.update(dt);
    if (app.chunks) chunkAt(); // land beyond the town (P3-10b): load/unload around the player before the feet are read
    app.controls.update(dt);
    if (app.interact && app.interact.update) app.interact.update(dt);
    app.world.update(dt);
    // Test mode: step(dt) only advances time; the animation loop below still draws every real frame. Drawing on every
    // step queued hundreds of software-GL frames in T30 and stalled the compositor (no rAF, clicks and screenshots hung).
    if (!flags.test) render();
    else { // picking (click-to-walk) still sees the stepped camera, including the lens the map sets before a draw
      applyCamera();
      if (app.map && typeof app.map.applyCamera === "function") app.map.applyCamera(camera);
      camera.updateMatrixWorld();
    }
  };

  window.addEventListener("resize", () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  // Frame probe (plan 07): real frames feed it only in WALK with the tab visible; ?test=1 feeds it only via
  // __perf.feed(ms[]), so slow software GL in tests never changes the tier.
  const probe = createProbe({
    tier: pick.tier, pinned: pick.pinned,
    onDrop: (t) => applyTier(app, t, dpr),
    onSlow: () => note("slow-gpu", "This computer is struggling"),
  });
  const perf = {
    get tier() { return app.world.tier || probe.tier; },
    get avgMs() { return probe.state().avgMs; },
    state: () => ({ ...probe.state(), tier: app.world.tier || probe.tier }),
  };
  if (flags.test) perf.feed = (ms) => { for (const v of [].concat(ms)) probe.feed(+v); return perf.state(); };
  app.perf = perf;
  const hooks = installHooks(app, flags);
  import("./ui/nametags.js").then((m) => { app.nametags = m.initNametags(app); }).catch((err) => console.error("nametags:", err)); // P3-09a: after hooks, so app.hooks exists
  import("./ui/help.js").then((m) => { app.help = m.initHelp(app); }).catch((err) => console.error("help:", err)); // P3-03: Controls button + H card
  import("./interact/landmarks.js").then((m) => m.initLandmarks(app)).then((l) => { app.landmarks = l; }).catch((err) => console.error("landmarks:", err)); // P3-14: landmarks, card, compass, B = back to town
  import("./world/landmarks/index.js").then((m) => { app.places = m.initPlaces(app); }).catch((err) => console.error("places:", err)); // P3-15a: Escalante, Maze hill extras, cemetery
  import("./world/ambient.js").then((m) => { app.ambient = m.initAmbient(app); }).catch((err) => console.error("ambient:", err)); // P3-18: dust wisps and night birds over the open land
  import("./train/index.js").then((m) => m.initTrain(app)).then((t) => { app.train = t; }).catch((err) => console.error("train:", err)); // P3-12: Sweetwater train (call, wait, leave)
  import("./map/region.js").then((m) => { app.region = m.initRegion(app); }).catch((err) => console.error("region:", err)); // P3-19: region map (M twice) + fast travel
  import("./dialogue/index.js").then((m) => m.initDialogue(app)).then((d) => { app.dialogue = d; }).catch((err) => console.error("dialogue:", err)); // P3-06: talk loop, after help so its row hook exists
  if (flags.obs || /[?&]perf=1/.test(location.search)) exposePerf(window, perf);
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const ms = now - last, dt = Math.min(0.1, ms / 1000);
    last = now;
    if (!flags.test && ms < 250 && app.mode.current === "WALK" && !document.hidden) probe.feed(ms);
    if (flags.test) render(); // test mode: time only moves through __logan.step(dt)
    else app.tick(dt);
  });
  render();
  performance.mark("first-frame");
  // P3-10b: the land beyond the town loads after the first frame (lazy), 12 chunk builds per update to spread the cost.
  import("./world/chunks.js").then(async (m) => {
    const solids = await import("./world/solids.js"); // P3-13a: buttes, mesas, ranch, camp, cabins and trestle piers are solid
    const chunks = m.createChunks({ maxBuilds: 12, budgetMs: flags.test ? Infinity : 6, colliderSource: solids.solidsForChunk });
    scene.add(chunks.group);
    app.chunks = chunks;
    if (app.world && typeof app.world.register === "function") app.world.register({ setRig: (n) => chunks.setRig(n) }); // day ground for LANDING / MAP
    // test/obs hook: __logan.ext("chunks")() -> counts; ("chunks")(x, z) also gives the mesh ground height there
    if (app.hooks) app.hooks.register("chunks", (x, z) => ({
      loaded: chunks.stats.loaded, tris: chunks.stats.tris, built: chunks.stats.built, disposed: chunks.stats.disposed,
      far: camera.far, tier: app.world.tier || pick.tier, ground: Number.isFinite(x) ? chunks.groundAt(x, z) : null,
      camY: camera.position.y, colliders: chunks.colliders.size, meshes: chunks.group.children.length,
    }));
    chunkAt();
  }).catch((err) => console.error("chunks:", err));
  clearTimeout(slowTimer);
  setProgress(1);
  document.documentElement.classList.add("ready");
  import("./resume.js").then((m) => m.initResume(app, location.search)).catch((err) => console.error("resume:", err));
  hooks.setReady();
}

boot().catch((err) => {
  console.error("Logan boot failed:", err);
  document.documentElement.classList.add("boot-failed");
});
