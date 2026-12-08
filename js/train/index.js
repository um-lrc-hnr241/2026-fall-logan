// js/train/index.js (P3-12, P3-16b): wires the train into the running game.
// Prompt: on the platform "E · Call the train" (no train, or an ambient pass), "E · Board" while it waits. Both are provider kind "board"
// for the shared picker (pick.js); the id differs per wording so the HUD repaints when it changes. The five other halts (halts.js) join the
// same provider. E at a waiting train = Board: mode RIDE, the destination list (ridehud.js), then ride.js drives the train and the camera sits
// at the seat (free look: drag or arrows) until arrival, when the player stands on the destination platform in WALK again. One train mesh:
// the ride, a visiting train and the lingering train after a ride all pose it from `rideCars`; the Sweetwater ambient controller only
// drives it when none of those is active (it stays frozen, not reset, until the ride departs, so Esc leaves it waiting).
// The world runs the controller in WALK and RIDE; MAP and READER freeze it. Cues go out on the bus (ambient:cue); with the sound off and
// the player within 150 m a caption toast stands in for them.
import { createTrainController, arcAtZ } from "./controller.js";
import { createTrainMesh } from "./train.js";
import { TIERS } from "../style/lighting.js";
import { createRoute, snapLegs } from "./route.js";
import { createRide } from "./ride.js";
import { createHalts, createRails, haltFaces } from "./halts.js";
import { createRideHud } from "../ui/ridehud.js";
import { CAR_OFFSETS } from "./controller.js";
import { trackPath } from "../world/biome-data.js";
import { heightAt, walkable } from "../world/height.js";
import { createStationCall, createHopFade } from "./station.js";
import { STR } from "../interact/strings.js";

const SEAT_X = 0.55, SEAT_Y = 2.4; // eye position in the first coach: metres right of the centreline, above the railhead
const CAPTIONS = { whistle: "A train whistle", brake: "Brakes squeal", bell: "A bell rings", clatter: "Wheels on the rails" };
const MIND = "Mind the train";

export async function initTrain(app, env = {}) {
  const win = env.win || window;
  let data = env.data;
  if (!data) {
    try { const r = await fetch("data/train.json", { cache: "no-cache" }); data = r.ok ? await r.json() : null; } catch { data = null; }
  }
  let lm = env.landmarks;
  if (!lm) {
    try { const r = await fetch("data/landmarks.json", { cache: "no-cache" }); lm = r.ok ? await r.json() : null; } catch { lm = null; }
  }
  const stop = data && data.stops && data.stops.find((s) => s.id === "sweetwater");
  const track = app.world && app.world.biome && app.world.biome.track;
  if (!stop || !stop.platform || !track) return null;
  const testMode = /[?&]test=1/.test((win.location && win.location.search) || "");
  const emit = (n, p) => { if (app.bus) app.bus.emit(n, p); };
  const px = stop.platform.x, pz = stop.platform.z;
  const plat = { x: (px[0] + px[1]) / 2, z: stop.z };
  const stopS = arcAtZ(track, stop.z);
  const far = data.far || {}, call = data.call || {}, cues = data.cues || {};
  const fogFar = () => {
    const f = app.three && app.three.scene && app.three.scene.fog;
    return f && Number.isFinite(f.far) ? f.far : (TIERS[(app.world && app.world.tier) || "high"] || TIERS.high).far;
  };
  const collide = app.controls && app.controls.collision;
  const toast = (t) => { if (app.hud && app.hud.toast) app.hud.toast(t, 2200); };
  const soundOn = () => !!(app.sound && app.sound.isPlaying && app.sound.isPlaying());
  const range = Number.isFinite(cues.captionRange) ? cues.captionRange : 150;
  const pose = () => (app.controls && app.controls.pose ? app.controls.pose() : null);

  const busEmit = (name, payload) => {
    emit(name, payload);
    if (name !== "ambient:cue" || soundOn()) return;
    const p = pose();
    if (!p || Math.hypot(p.x - payload.x, p.z - payload.z) > range) return;
    const text = payload.reason === "mind" ? MIND : CAPTIONS[payload.cue];
    if (text) toast(text);
  };
  const ctl = createTrainController({
    track, stopS, platform: plat, fogFar, emit: busEmit, collide,
    cfg: { dwell: call.dwell, leave: call.leave, passEvery: far.passEvery, passFar: far.passFar, passNear: far.passNear, passSpeed: far.speed },
  });
  const mesh = createTrainMesh();

  // ---- the ride (P3-16b) ----
  const route = createRoute(snapLegs(data, trackPath)); // track legs re-cut from the real line; the spur keeps its points
  const ride = createRide(route, { emit, heightAt });
  const swIdx = route.stopIndex(stop.id);
  const rideCars = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, h: 0 })); // the one set of car poses for ride / visiting / lingering train
  const tmp = { x: 0, z: 0, h: 0 };
  const walkOk = (x, z) => walkable(x, z, 905);
  const halts = createHalts({ sweetwater: { platform: stop.platform, z: stop.z }, faces: haltFaces(lm), route, heightAt, walkable: walkOk, cars: rideCars, collide, emit: busEmit, onBoard: (i, h) => startRide(i, h) });
  const rails = createRails(route, trackPath, heightAt);
  const doc = win.document;
  const hud = createRideHud({ doc, ui: app.ui, input: app.controls && app.controls.input });
  const cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const look = { yaw: 0, pitch: 0, drag: false };
  const linger = { on: false, t: 0, fade: 0 };
  const trip = { after: [], steps: null, hold: 0 };
  let arrivedT = 0, lastPoseX = 0, lastPoseZ = 0;
  const inRide = () => ride.out.phase !== "idle";
  const walkCam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }; // the player's own view from the platform while the "Where to?" list is open
  const camFn = () => {
    if (ride.out.phase === "choosing") return walkCam;
    // window seat: inside the first coach (car 2), right-hand window, eye 0.55 m in from the wall; base view looks out sideways
    const c = rideCars[2], hs = Math.sin(c.h), hc = Math.cos(c.h);
    cam.x = c.x + hc * SEAT_X; cam.z = c.z - hs * SEAT_X; cam.y = c.y + SEAT_Y;
    cam.yaw = c.h - Math.PI / 2 + look.yaw;
    cam.pitch = look.pitch;
    return cam;
  };
  const standFor = (i) => {
    if (i === swIdx) return { x: (px[0] + px[1]) / 2, z: stop.z, yaw: Math.PI / 2 }; // faces west: the station and the town, not the rails
    const hl = halts.find(i);
    return hl ? hl.stand : { x: route.stops[i].x + 4.6, z: route.stops[i].z, yaw: Math.PI / 2 };
  };
  const clampPitch = (v) => (v < -0.4 ? -0.4 : v > 0.5 ? 0.5 : v); // only what the window shows: no looking through the walls
  const clampYaw = (v) => (v < -0.8 ? -0.8 : v > 0.8 ? 0.8 : v);
  const cv = app.three && app.three.canvas;
  if (cv && cv.addEventListener) {
    cv.addEventListener("pointerdown", () => { if (inRide()) look.drag = true; });
    win.addEventListener("pointermove", (e) => { if (look.drag && inRide()) { look.yaw = clampYaw(look.yaw - (e.movementX || 0) * 0.004); look.pitch = clampPitch(look.pitch - (e.movementY || 0) * 0.004); } });
    win.addEventListener("pointerup", () => { look.drag = false; });
  }
  win.addEventListener("keydown", (e) => {
    if (!inRide() || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "ArrowLeft") look.yaw = clampYaw(look.yaw + 0.1); else if (e.code === "ArrowRight") look.yaw = clampYaw(look.yaw - 0.1);
    else if (e.code === "ArrowUp") look.pitch = clampPitch(look.pitch + 0.08); else if (e.code === "ArrowDown") look.pitch = clampPitch(look.pitch - 0.08);
  });

  function startRide(i, h) {
    if (!app.mode || app.mode.current !== "WALK" || inRide()) return false;
    if (!app.mode.request("RIDE")) return false;
    if (!ride.board(i, h)) { app.mode.request("WALK"); return false; }
    linger.on = false; look.yaw = look.pitch = 0; look.drag = false; arrivedT = 0;
    const wp = pose();
    if (wp) { walkCam.x = wp.x; walkCam.z = wp.z; walkCam.y = (Number.isFinite(wp.y) ? wp.y : heightAt(wp.x, wp.z)) + 1.65; walkCam.yaw = wp.yaw || 0; walkCam.pitch = wp.pitch || 0; }
    if (app.cameraRig) app.cameraRig.setOverride(camFn); // after entering RIDE: the rig clears itself when the mode is left
    const entries = ride.destinations().map((d) => ({ index: d, label: route.stops[d].label }));
    hud.showList(entries, chooseDest, cancelRide);
    return true;
  }
  function chooseDest(d) {
    const from = ride.out.stop;
    if (!ride.choose(d)) { app.mode.request("WALK"); ride.cancel(); return; }
    if (from === swIdx) ctl.reset(); else halts.drop(); // the waiting train is the ride's from now on
    trip.steps = route.planTrip(from, d);
    trip.after.length = 0;
    let acc = 0;
    for (let k = trip.steps.length - 1; k >= 0; k--) { trip.after[k] = acc; acc += route.legs[trip.steps[k].leg].duration; }
    hud.showRide(() => ride.skip());
  }
  function cancelRide() { // Esc before departure: the train keeps waiting
    const at = ride.out.stop;
    ride.cancel();
    if (at !== swIdx) halts.release();
    if (app.cameraRig) app.cameraRig.setOverride(null);
    if (app.mode.current === "RIDE") app.mode.request("WALK");
  }
  function finishRide() {
    const dest = ride.out.dest, st = standFor(dest);
    hud.hideRide();
    if (app.cameraRig) app.cameraRig.setOverride(null);
    ride.getOff();
    if (app.mode.current === "RIDE") app.mode.request("WALK"); // controls resume
    if (app.controls) app.controls.setPose({ x: st.x, z: st.z, yaw: st.yaw, pitch: 0 });
    linger.on = true; linger.t = 0; linger.fade = 0;
    toast(route.stops[dest].label);
  }
  function poseRideCars() {
    const o = ride.out;
    for (let k = 0; k < 4; k++) {
      const c = rideCars[k], off = CAR_OFFSETS[k];
      if (o.legId >= 0) { route.sampleExt(o.legId, o.s + off, o.rev, tmp); c.x = tmp.x; c.z = tmp.z; c.h = tmp.h; }
      else { c.x = o.x + Math.sin(o.h) * off; c.z = o.z + Math.cos(o.h) * off; c.h = o.h; }
      c.y = heightAt(c.x, c.z) + 0.15;
    }
  }
  function rideTick(dt) {
    const o = ride.out;
    if (o.phase === "arrived") { arrivedT += dt; if (arrivedT >= 0.8) finishRide(); return; }
    if (o.phase === "departing" || o.phase === "riding") {
      const k = o.legIndex, step = trip.steps && trip.steps[k];
      if (step) hud.setRide(route.stops[step.to].label, o.timeLeft - trip.after[k]);
    }
    // chunks load around controls.pose(): keep it near the train, a few times a minute (setPose allocates, so not every frame)
    if (app.controls && Math.abs(o.x - lastPoseX) + Math.abs(o.z - lastPoseZ) > 40) { lastPoseX = o.x; lastPoseZ = o.z; app.controls.setPose({ x: o.x, z: o.z }); }
  }

  const onPlatform = (p, pad) => p.x >= px[0] - pad && p.x <= px[1] + pad && p.z >= pz[0] - pad && p.z <= pz[1] + pad;
  const pad = Number.isFinite(call.promptRadius) ? call.promptRadius : 1.5;
  const own = {
    pick(p, curId) {
      const k = ctl.promptKind();
      if (!k) return null;
      const id = k === "board" ? "train-board" : "train-call";
      if (!onPlatform(p, curId === id ? pad : 0)) return null;
      const dist = Math.hypot(p.x - plat.x, p.z - plat.z);
      return { kind: "board", id, ref: { id, x: plat.x, z: plat.z, verb: k }, dist, angle: 0, score: dist / 40 };
    },
    model(ref) {
      const action = ref.verb === "board" ? STR.keyBoard : STR.keyCallTrain;
      return { id: ref.id, kind: "board", coming: false, key: "E", action, label: "train", sub: null, text: action };
    },
    activate(ref) {
      if (ref.verb === "board") { const h = ctl.cars[0].h; const ok = ctl.board(); if (ok) rideCars.forEach((c, k) => { Object.assign(c, ctl.cars[k]); }); return ok && startRide(swIdx, h); }
      linger.on = false;
      return ctl.call(pose());
    },
  };
  // one "board" provider for the picker (it finds model/activate by kind): Sweetwater first, then the halts
  const provider = {
    kind: "board",
    pick: (p, curId) => own.pick(p, curId) || halts.provider.pick(p, curId),
    model: (ref) => (ref.hl ? halts.provider.model(ref) : own.model(ref)),
    activate: (ref) => { if (ref.hl) { linger.on = false; return halts.provider.activate(ref); } return own.activate(ref); },
  };
  if (app.interact && app.interact.addProvider) app.interact.addProvider(provider);

  // the station building (walk through its door, or E at it): call the train and hop onto the platform (interact/places.js owns the door zone and prompt)
  if (app.interact && app.interact.onStation && app.controls && app.controls.setPose) {
    const reduced = () => !!(win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const sc = createStationCall({
      ctl, platform: { x: px, z: pz }, doorZ: stop.z, pose, setPose: (p) => app.controls.setPose(p),
      fade: createHopFade(win, reduced), onCall: () => { linger.on = false; },
    });
    app.interact.onStation(() => { sc.enter("station"); return true; });
    app.stationCall = sc;
  }

  const addRow = (row, before) => { const add = app.hooks && app.hooks.get && app.hooks.get("help.addRow"); return add ? add(row, before) : false; };
  const offerRow = () => {
    const a = addRow({ id: "train", keys: ["E"], action: "At a train stop: call the train", note: "Stand on the platform, press E again to board" }, "map");
    return a && addRow({ id: "ride-skip", keys: ["Enter"], action: "Skip ride" }, "map");
  };

  let rowAdded = false, ghost = null;
  const frame = (dt, ctx) => {
    if (!rowAdded) rowAdded = !!offerRow();
    const mode = ctx && ctx.mode;
    ride.update(dt);
    if (inRide()) rideTick(dt);
    const p = inRide() ? null : ctx && ctx.pose ? ctx.pose : pose();
    halts.update(dt, p);
    if (linger.on) { linger.t += dt; linger.fade = linger.t > 5 ? Math.min(1, (linger.t - 5) / 1.5) : 0; if (linger.fade >= 1) linger.on = false; }
    if (!inRide()) mesh.setSeated(false);
    if (inRide()) { poseRideCars(); mesh.update(rideCars, 0, true); mesh.setSeated(ride.out.phase !== "choosing"); }
    else if (halts.visible()) mesh.update(rideCars, 0, true);
    else if (linger.on) mesh.update(rideCars, linger.fade, true);
    else { ctl.update(dt, { pose: p, mode, rail: ghost }); mesh.update(ctl.cars, ctl.fade, ctl.visible); }
  };
  const mod = { update: frame, setTier: (t) => { mesh.setTier(t); halts.setTier(t); }, setRig: () => {}, meshes: [mesh.group, rails.mesh, halts.group], runIn: ["WALK", "RIDE"] };
  if (app.world && app.world.register) app.world.register(mod);

  const api = {
    ctl, mesh, provider, stopS, ride, route, halts, hud, rails, call: () => ctl.call(pose()),
    state: () => ({ ...ctl.state(), mesh: mesh.stats(), prompt: ctl.promptKind() }),
    rideState: () => ({ ...ride.out, seat: { ...ride.out.seat }, mode: app.mode && app.mode.current, cam: { ...cam }, look: { yaw: look.yaw, pitch: look.pitch }, linger: linger.on, halts: halts.state(), list: hud.state(), railTris: rails.tris, cars: rideCars.map((c) => ({ ...c })) }),
  };
  if (app.hooks) {
    app.hooks.register("train.state", api.state);
    app.hooks.register("ride.state", api.rideState);
    if (testMode) app.hooks.register("train.ghost", (p) => { ghost = p ? { x: p.x, z: p.z } : null; return ghost; }); // test only: a stand-in player for the yield rule
    if (testMode) app.hooks.register("train.at", (off) => { const o = {}; ctl.at(stopS + off, o); return { x: o.x, z: o.z, h: o.h }; }); // a point on the line, off metres from the platform centre
  }
  return api;
}
