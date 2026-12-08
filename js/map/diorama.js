// js/map/diorama.js (WP11 + WP12b): the daytime diorama. It is the LANDING view and the M map, from the same scene
// as the town (plan 03 decision 1). Pinned signature (master 3.2): app.map = initMap(app) ->
//   {open(), close(), update(dt), setVisited(ids), setPlayer(x,z,yaw), pick(id), dispose(), onMode(next, prev)}
// plus walkThere(id), read(id), state(), isOpen().
// Far plane for the diorama camera: the town camera's own far plane (biome-data.js), so the far landscape is not clipped.
import { CAMERA_FAR } from "../world/biome-data.js";
export const DIORAMA_FAR = CAMERA_FAR;

// How it reaches the frame without editing main.js (owned elsewhere):
//   * time: app.mode.update is wrapped once, so map.update(dt) runs right after the mode machine in every tick
//     (and in ?test=1 __logan.step). If main.js ever calls app.map.update itself, set app.map.ownsTick = false.
//   * camera: scene.onBeforeRender writes the diorama / flight camera whenever mode.overview() is true (LANDING,
//     FLY_IN's first half, FLY_UP, MAP) and restores main's fov / far otherwise. main.js keeps its own
//     overview() as the fallback when this module is absent.
// Keys: M (WALK -> map, MAP -> back) through controls.input; Esc in MAP closes the card first, then the map.
// Rig: the mode machine switches world.setRig('day'|'night') (rigFor); the table shows only on the day rig.
import * as THREE from "three";
import { createFlight, eyeCam, camState, FLY_UP_SECONDS, MAP_AT_SECONDS } from "./flight.js";
import { plateFor, plateRim, fitDistance, dioramaCam, landingCam, LANDING, makeTable, makeHere, DIORAMA_FOV } from "./table.js";
import { createMarkers } from "./markers.js";
import { createMapUI } from "./panel.js";

export const SWAY_RAD = (2.5 * Math.PI) / 180; // landing sway amplitude (azimuth)
export const SWAY_PERIOD = 26; // s
const NARROW_ASPECT = 0.8; // phone portrait: the map frames the places themselves
const NARROW_FILL = Object.freeze({ x: 0.84, y: 0.5 }); // leaves the Places panel (bottom) and the top buttons clear
const OVERVIEW_MODES = new Set(["LANDING", "MAP", "FLY_UP", "FLY_IN"]);

export function initMap(app, env = {}) {
  const doc = env.doc !== undefined ? env.doc : (typeof document !== "undefined" ? document : null);
  const win = env.win !== undefined ? env.win : (typeof window !== "undefined" ? window : null);
  const three = app.three || {};
  const { scene, camera, renderer } = three;
  const layout = app.layout;
  const places = layout ? layout.places() : [];
  const reduced = env.reducedMotion || (() => {
    if (win && win.LOGAN_CAPS && win.LOGAN_CAPS.reducedMotion) return true;
    return !!(win && typeof win.matchMedia === "function" && win.matchMedia("(prefers-reduced-motion: reduce)").matches);
  });
  const modeNow = () => (app.mode ? app.mode.current : "LANDING");
  const eyeH = () => (app.controls && (typeof app.controls.cameraY === "function" ? app.controls.cameraY() : app.controls.eyeHeight)) || 1.65; // real camera height: a jump or deck counts

  const plate = layout ? plateFor(layout) : { cx: 0, cz: 0, r: 60 };
  const base = camera ? { fov: camera.fov, far: camera.far } : { fov: 70, far: 500 };
  let fitKey = "", fitD = 300, fitCtr = null;
  let swayT = 0;
  let flight = null; // {dir:'up'|'down', f, mapAt, requested}
  let pending = null; // deferred mode request (never request inside onMode: other handles are mid-transition)
  let target = null; // Walk there: pose to land on
  let selected = null;
  let removeEsc = null;
  let player = { x: 0, z: 0, yaw: 0 };
  let visited = new Set(app.store && app.store.visited ? app.store.visited() : []);

  // ---- three.js parts ----
  const table = scene && layout ? makeTable(plate, layout, doc) : null;
  const here = scene ? makeHere() : null;
  const markers = scene ? createMarkers(places, doc) : null;
  if (scene) {
    if (table) scene.add(table);
    scene.add(here.group, markers.group);
    markers.paint(visited, null);
  }
  const ray = new THREE.Raycaster();

  // ---- DOM ----
  const ui = doc && doc.body ? createMapUI(doc, places, {
    select: (id, anchor) => map.pick(id, anchor),
    highlight: (id) => { selected = id; if (markers) markers.paint(visited, selected); },
    walk: (id) => map.walkThere(id),
    read: (id) => map.read(id),
    back: () => map.close(),
    closeCard: () => closeCard(),
  }) : null;
  if (ui) ui.setVisited(visited);

  function closeCard(restoreFocus = true) {
    if (ui) ui.closeCard(restoreFocus);
    selected = null;
    if (markers) markers.paint(visited, null);
  }

  // ---- camera ----
  const aspect = () => (camera && camera.aspect) || 1;
  function dioD() {
    const outside = Math.hypot(player.x - plate.cx, player.z - plate.cz) > plate.r - 2;
    const key = aspect().toFixed(3) + (modeNow() === "MAP" ? "m" : "") + (modeNow() === "MAP" && outside ? `:${player.x.toFixed(0)},${player.z.toFixed(0)}` : "");
    if (key !== fitKey) {
      fitKey = key;
      const ctr = new THREE.Vector3(plate.cx, 0, plate.cz);
      if (aspect() < NARROW_ASPECT && modeNow() === "MAP" && !key.includes(":")) { // phones: frame the places, not the whole plate, so the round markers spread out
        const pts = [];
        for (const p of places) pts.push(new THREE.Vector3(p.x, (p.h || 3) + 3, p.z));
        const bx = pts.reduce((a, v) => a + v.x, 0) / (pts.length || 1), bz = pts.reduce((a, v) => a + v.z, 0) / (pts.length || 1);
        fitD = fitDistance(new THREE.Vector3(bx, 0, bz), pts, aspect(), undefined, undefined, NARROW_FILL);
        fitCtr = { x: bx, z: bz };
      } else {
        fitCtr = null;
        fitD = fitDistance(ctr, plateRim(plate, key.includes(":") ? [player] : []), aspect());
      }
    }
    return fitD;
  }
  const sway = () => ((modeNow() === "LANDING" || modeNow() === "FLY_IN") && !reduced() ? Math.sin((swayT / SWAY_PERIOD) * Math.PI * 2) * SWAY_RAD : 0);
  const landingView = () => app.world && app.world.biome && (modeNow() === "LANDING" || modeNow() === "FLY_IN");
  const dioCam = () => { const d = dioD(); return landingView() ? landingCam(plate, d, sway(), aspect()) : dioramaCam(fitCtr && modeNow() === "MAP" ? { ...plate, cx: fitCtr.x, cz: fitCtr.z } : plate, d, sway()); };

  function setLens(fov, far) {
    if (!camera) return;
    if (camera.fov !== fov || camera.far !== far) { camera.fov = fov; camera.far = far; camera.updateProjectionMatrix(); }
  }
  const isDay = () => !app.world || app.world.rig === undefined || app.world.rig === "day" || app.world.rig === "landing" || app.world.look === "landing"; // the landing look is night-rigged, but the overview (table fallback, header) still counts as the diorama
  const tableMode = () => !(app.world && app.world.biome); // the biome's near ring replaces the table when it exists
  const named = (n) => (app.world && app.world.root ? app.world.root.getObjectByName(n) : null);
  let scenery = null; // world parts hidden on the table: [obj, wasVisible]
  function showTable(on) {
    if (!table) return;
    on = on && tableMode();
    if (on === table.visible) return;
    table.visible = on;
    if (on) {
      scenery = [];
      for (const o of [named("ground"), named("road"), named("plaza"), app.world && app.world.mesas, app.world && app.world.sky]) {
        if (o) { scenery.push([o, o.visible]); o.visible = false; }
      }
    } else if (scenery) {
      for (const [o, v] of scenery) o.visible = v;
      scenery = null;
    }
  }

  /** Called from scene.onBeforeRender: the camera for this frame. Returns true when the map drove it. */
  function applyCamera(cam = camera) {
    if (!cam) return false;
    if (!hookReg && app.hooks && app.hooks.register) regHook();
    const m = modeNow();
    const over = app.mode && typeof app.mode.overview === "function" ? app.mode.overview() : OVERVIEW_MODES.has(m);
    const day = isDay();
    showTable(over && day);
    const mapUi = m === "MAP" || (!!flight && flight.dir === "up"); // booleans: three.js skips only visible === false
    if (markers) markers.group.visible = mapUi && day;
    if (here) here.group.visible = (m === "MAP" || m === "FLY_UP") && day;
    const root = doc && doc.documentElement;
    const view = over && day ? "diorama" : "town";
    if (root && root.dataset && root.dataset.view !== view) root.dataset.view = view; // index.html styles the header for day
    if (!over) {
      setLens(base.fov, base.far);
      if (ui) ui.setHere(0, 0, false);
      return false;
    }
    if (flight) {
      cam.far = DIORAMA_FAR;
      flight.f.apply(cam);
    } else {
      const c = dioCam();
      cam.position.copy(c.pos);
      cam.quaternion.copy(c.quat);
      setLens(c.fov, DIORAMA_FAR);
    }
    if (cam.far !== DIORAMA_FAR) { cam.far = DIORAMA_FAR; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
    const H = (renderer && renderer.domElement && renderer.domElement.clientHeight) || (win && win.innerHeight) || 800;
    if (markers) markers.resize(H, cam.fov);
    // "You are here" label follows the marker on screen
    if (ui) {
      const show = m === "MAP" && !flight && here && here.group.visible;
      if (show && renderer && renderer.domElement) {
        const v = new THREE.Vector3(here.x, 0.3, here.z).project(cam);
        const r = renderer.domElement.getBoundingClientRect();
        let hx = r.left + ((v.x + 1) / 2) * r.width, hy = r.top + ((1 - v.y) / 2) * r.height - 24;
        if (win && win.innerWidth <= 700 && ui.here) { // phones: slide the label clear of the round markers
          const mk = markerPoints(cam), w = ui.here.offsetWidth || 110, h = ui.here.offsetHeight || 22, pad = MARKER_HALF + 3;
          const hit = (x, y) => mk.some((q) => q.x > x - w / 2 - pad && q.x < x + w / 2 + pad && q.y > y - h - pad && q.y < y + pad);
          const x0 = hx, y0 = hy;
          let found = false;
          for (const dy of [0, 22, 44, 66, 90, 120, 160, -60, -100]) {
            for (const dx of [0, -70, 70, -130, 130]) {
              const x = Math.min(Math.max(x0 + dx, r.left + w / 2 + 4), r.right - w / 2 - 4), y = y0 - dy;
              if (!hit(x, y)) { hx = x; hy = y; found = true; break; }
            }
            if (found) break;
          }
        }
        ui.setHere(hx, hy, v.z < 1);
      } else ui.setHere(0, 0, false);
    }
    return true;
  }
  const MARKER_HALF = 15; // markers.js MARKER_PX / 2
  /** Screen centres (CSS px) of the place markers through camera cam. */
  function markerPoints(cam) {
    const out = [];
    if (!markers || !renderer || !renderer.domElement) return out;
    const r = renderer.domElement.getBoundingClientRect(), v = new THREE.Vector3();
    for (const [id, it] of markers.items) {
      v.copy(it.sprite.position).project(cam);
      out.push({ id, x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height });
    }
    return out;
  }
  let hookReg = false; // app.hooks may not exist yet when initMap runs: register on the first camera tick
  const regHook = () => { hookReg = true; app.hooks.register("rig.look", () => { const f = scene && scene.fog; return { rig: app.world && app.world.rig, look: app.world && app.world.look, fog: f ? [f.near, f.far, f.color.getHexString()] : null }; }); app.hooks.register("rig.set", (n) => { if (app.world && typeof app.world.setRig === "function") app.world.setRig(n); return app.world && app.world.look; }); app.hooks.register("map.markers", () => (camera ? (camera.updateMatrixWorld(true), markerPoints(camera)) : [])); };
  let prevBefore = null;
  if (scene) {
    prevBefore = scene.onBeforeRender;
    scene.onBeforeRender = function (r, s, cam, rt) {
      if (typeof prevBefore === "function") prevBefore.call(this, r, s, cam, rt);
      if (cam === camera) applyCamera(cam);
    };
  }

  // ---- flights (WP12b) ----
  function startUp() {
    const p = app.controls && app.controls.pose ? app.controls.pose() : { x: 0, z: 0, yaw: 0, pitch: 0 };
    map.setPlayer(p.x, p.z, p.yaw);
    if (reduced()) { flight = null; pending = "MAP"; return; }
    const from = camera ? camState(camera) : eyeCam(p, eyeH(), base.fov);
    flight = { dir: "up", f: createFlight(from, dioCam, FLY_UP_SECONDS), mapAt: MAP_AT_SECONDS, requested: false };
  }
  function startDown() {
    if (target && app.controls && app.controls.setPose) app.controls.setPose(target);
    const p = app.controls && app.controls.pose ? app.controls.pose() : { x: player.x, z: player.z, yaw: player.yaw, pitch: 0 };
    target = null;
    if (reduced()) { flight = null; pending = "WALK"; return; }
    const from = camera ? camState(camera) : dioCam();
    flight = { dir: "down", f: createFlight(from, eyeCam(p, eyeH(), base.fov), FLY_UP_SECONDS), requested: false };
  }

  function pushEsc() {
    const input = app.controls && app.controls.input;
    if (removeEsc || !input || typeof input.pushEsc !== "function") return;
    removeEsc = input.pushEsc(() => {
      if (modeNow() !== "MAP") return false;
      if (ui && ui.cardId) { closeCard(); return true; }
      map.close();
      return true;
    });
  }
  function popEsc() { if (removeEsc) { removeEsc(); removeEsc = null; } }

  const map = {
    /** True when main.js does not call map.update itself (the mode.update wrap below drives it). */
    ownsTick: true,
    DIORAMA_FAR,
    plate,
    table, markers, here,
    ui,
    isOpen: () => modeNow() === "MAP",
    /** WALK -> FLY_UP (-> MAP when the move ends). */
    open() { return modeNow() === "WALK" && !!app.mode && app.mode.request("FLY_UP"); },
    /** MAP -> FLY_UP (-> WALK at the same pose, or at the Walk there target). */
    close() { closeCard(); return modeNow() === "MAP" && !!app.mode && app.mode.request("FLY_UP"); },
    /** Card "Walk there": fly down to layout.approach(id). */
    walkThere(id) {
      if (modeNow() !== "MAP" || !layout || !layout.has(id)) return false;
      const a = layout.approach(id);
      target = { x: a.x, z: a.z, yaw: a.yaw, pitch: 0 };
      map._walkId = id;
      return map.close();
    },
    /** Card "Read it": the same openPlace as E (reader returns to MAP). */
    read(id) {
      closeCard(false); // the reader emits place:open itself
      return !!(app.interact && app.interact.openPlace && app.interact.openPlace(id));
    },
    /** Select a place: card + highlighted marker. anchor = {x,y} CSS px or a panel button element. */
    pick(id, anchor) {
      if (!layout || !layout.has(id)) return false;
      selected = id;
      if (markers) markers.paint(visited, selected);
      if (ui) {
        ui.openCard(layout.place(id), anchor);
        if (anchor && typeof anchor.getBoundingClientRect === "function") ui.focusCard();
      }
      if (app.bus) app.bus.emit("place:select", { id });
      return true;
    },
    setVisited(ids) {
      visited = new Set(ids || []);
      if (markers) markers.paint(visited, selected);
      if (ui) ui.setVisited(visited);
    },
    setPlayer(x, z, yaw) {
      // P3-08: the player may leave town once the limit opens up; the "you are here" marker (and the map fit) stay on the plate
      const d = Math.hypot(x - plate.cx, z - plate.cz), k = d > plate.r - 2 ? (plate.r - 2) / d : 1;
      x = plate.cx + (x - plate.cx) * k; z = plate.cz + (z - plate.cz) * k;
      player = { x, z, yaw };
      if (here) here.set(x, z, yaw);
      if (ui) Object.assign(ui.root.dataset, { hereX: x.toFixed(3), hereZ: z.toFixed(3), hereYaw: yaw.toFixed(4) });
    },
    /** Read-only snapshot (tests, debugging). */
    state: () => ({ mode: modeNow(), flight: flight ? flight.dir : null, card: ui ? ui.cardId : selected, here: here ? { x: here.x, z: here.z, yaw: here.yaw, shown: here.group.visible } : null, table: !!(table && table.visible) }),
    /** dt in seconds; run once per tick after the mode machine. */
    update(dt) {
      dt = Math.max(0, dt || 0);
      swayT += dt;
      if (here) here.pulse(dt, reduced());
      if (app.region) app.region.update(dt); // P3-19: region fade, halt-platform finds
      if (pending) {
        const want = pending;
        pending = null;
        if (modeNow() === "FLY_UP" && app.mode) app.mode.request(want);
      }
      if (flight) {
        flight.f.advance(dt);
        if (flight.dir === "up" && !flight.requested && flight.f.t >= flight.mapAt - 1e-6 && modeNow() === "FLY_UP") {
          flight.requested = true;
          app.mode.request("MAP");
        }
        if (flight && flight.f.done) {
          const done = flight;
          flight = null;
          if (done.dir === "down" && modeNow() === "FLY_UP") app.mode.request("WALK");
        }
      }
      if (ui) ui.setState(modeNow(), !!flight);
      if (ui && here) ui.root.dataset.hereShown = modeNow() === "MAP" && isDay() ? "1" : "0";
    },
    onMode(next, prev) {
      if (next === "FLY_UP" && prev === "WALK") startUp();
      else if (next === "FLY_UP" && prev === "MAP") startDown();
      else if (next !== "MAP" && flight) flight = null; // cut short (e.g. a test hook request): land on the new mode
      if (next === "MAP") {
        if (ui) { ui.show(true); ui.setVisited(visited); }
        pushEsc();
        if (prev === "FLY_UP" && app.bus) app.bus.emit("map:open", {});
        if ((prev === "FLY_UP" || prev === "READER") && ui) ui.focusHeading();
      } else if (prev === "MAP") {
        if (ui) ui.show(false);
        popEsc();
        if (next === "FLY_UP" && app.bus) app.bus.emit("map:close", {});
      }
      if (next === "WALK" && prev === "FLY_UP" && map._walkId) {
        const p = app.controls && app.controls.pose ? app.controls.pose() : {};
        if (app.bus) app.bus.emit("walk:start", { id: map._walkId, x: p.x, z: p.z, map: true });
        map._walkId = null;
      }
      if (ui) ui.setState(next, !!flight);
    },
    dispose() {
      popEsc();
      if (unM) unM();
      if (scene) { scene.onBeforeRender = prevBefore || (() => {}); if (table) scene.remove(table); scene.remove(here.group, markers.group); markers.dispose(); }
      if (ui) ui.dispose();
      if (canvas) { canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointerup", onUp); }
      if (win) win.removeEventListener("logan:visited", onVisited);
      if (app.mode && wrapped && app.mode.update === wrapped) app.mode.update = baseUpdate;
    },
    applyCamera,
  };

  // ---- keys ----
  const input = app.controls && app.controls.input;
  const unM = input && typeof input.on === "function" ? input.on("KeyM", () => {
    const m = modeNow();
    if (m === "WALK") map.open();
    else if (m === "MAP" && !(app.region && app.region.onM())) map.close(); // P3-19: a second M opens the region view
  }) : null;

  // ---- picking: click a building on the table -> its card; click elsewhere closes the card ----
  const canvas = three.canvas && typeof three.canvas.addEventListener === "function" ? three.canvas : null;
  let downAt = null;
  const onDown = (e) => { downAt = modeNow() === "MAP" ? { x: e.clientX, y: e.clientY } : null; };
  const onUp = (e) => {
    if (!downAt || modeNow() !== "MAP" || flight) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    downAt = null;
    if (moved > 6) return;
    const id = pickAt(e.clientX, e.clientY);
    if (id) map.pick(id, { x: e.clientX, y: e.clientY });
    else closeCard();
  };
  function pickAt(x, y) {
    if (!camera || !canvas || !app.world || !app.world.targets) return null;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(app.world.targets, false).find((h) => h.object.userData && h.object.userData.placeId);
    return hit ? hit.object.userData.placeId : null;
  }
  map.pickAt = pickAt;
  if (canvas) { canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointerup", onUp); }

  // ---- visited from the reader (window event logan:visited) ----
  const onVisited = (e) => { const id = e && e.detail && e.detail.id; if (id) { visited.add(id); map.setVisited(visited); } };
  if (win && typeof win.addEventListener === "function") win.addEventListener("logan:visited", onVisited);

  // ---- tick: run right after the mode machine (see header) ----
  let baseUpdate = null, wrapped = null;
  if (app.mode && typeof app.mode.update === "function") {
    baseUpdate = app.mode.update;
    wrapped = function (dt) { const r = baseUpdate.call(this, dt); if (map.ownsTick) map.update(dt); return r; };
    app.mode.update = wrapped;
  }
  if (ui) ui.setState(modeNow(), false);
  return map;
}
