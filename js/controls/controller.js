// js/controls/controller.js (WP6): first-person controller. initControls(app) per master 3.2:
//   {setPose({x,z,yaw,pitch}), pose() (read-only copy), walkTo(idOrPose) -> {cancel()}, cancelWalk(), pause(), resume(),
//    update(dt)} plus onMode(next, prev), setLookSpeed(1..3), onClick(fn) (WP7 hook), input, eyeHeight, lookMode().
// Fixed-step friendly: update(dt) clamps dt to 0.1 and holds no timers, so ?test=1 __logan.step(dt) drives it exactly.
// Coordinates (master conv. 8): +z south, +x east; yaw 0 looks -z; forward = (-sin yaw, -cos yaw); yaw > 0 turns left.
import { createInput, activates } from "./input.js";
import { createCollision, PLAYER_RADIUS } from "./collide.js";
import { createJump, MAX_SUBSTEP, AIR_TAU, AIR_DECAY_TAU, DIP_TAU, STEP_SMOOTH_TAU, dipFor } from "./jump.js";
import { createPointer } from "./pointer.js";
import { createWalk, createFadeTeleport, rayFromPose, pickPoint, AUTO_SPEED } from "./path.js";
import { createMarker, createFadeOverlay } from "./marker.js";

export const EYE_HEIGHT = 1.65;
export const WALK_SPEED = 7;
export const RUN_SPEED = 13;
export { AUTO_SPEED }; // single source of truth lives in path.js
export const TURN_RATE = 1.8; // rad/s for the arrow keys
export const PITCH_LIMIT = (60 * Math.PI) / 180;
export const MAX_DT = 0.1;
const ACCEL_TIME = 0.12;
const WHEEL_TAU = 0.12;
const WHEEL_PX_TO_MPS = 0.078; // 90 px of deltaY = 7 m/s (WALK_SPEED)
export { JUMP_HEIGHT, GRAVITY } from "./jump.js";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrap = (a) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

export function initControls(app, env = {}) {
  const win = env.win || globalThis.window;
  const doc = env.doc || globalThis.document;
  const canvas = env.canvas || (app.three && app.three.canvas);
  const layout = app.layout;
  // layout.playerArea(): the radial world object (FEATURES.radialLimit on) or the old town box. Feet follow the chunk mesh
  // (app.chunks, wired lazily by main.js) and fall back to height.js until it loads; chunk colliders join the scan.
  const area = layout.playerArea();
  if (area && area.groundHeight) {
    const base = area.groundHeight;
    area.groundHeight = (x, z) => (app.chunks ? app.chunks.groundAt(x, z) : base(x, z));
  }
  const collision = createCollision((layout.allColliders || layout.colliders)(), area, { register: () => (app.chunks ? app.chunks.colliders : null) });
  const input = createInput(win, doc);

  let pose = { ...layout.spawn() };
  let paused = false;
  let vx = 0, vz = 0; // smoothed key velocity
  let wheelV = 0; // decaying forward velocity from the wheel (m/s, signed)
  const jmp = createJump(); // vertical half (jump.js): feet height y, vy, coyote, buffer
  let eyeY = 0; // smoothed feet height the camera follows (steps ease; the physical y stays exact)
  let dip = 0; // landing dip (m), springs back with DIP_TAU
  let airSpeed = WALK_SPEED; // horizontal speed cap in the air = the speed on the ground just before
  let clickResolver = null; // setClickResolver(fn): fn(hit, ev) -> true consumes the click
  let walk = null; // {w: path.createWalk | fade: path.createFadeTeleport, onArrive, id}
  const marker = env.marker !== undefined ? env.marker : (app.three && app.three.scene ? createMarker(app.three.scene) : null);
  const fadeOverlay = env.fade || createFadeOverlay(doc);
  const reducedMotion = env.reducedMotion || (() => !!(win && typeof win.matchMedia === "function" && win.matchMedia("(prefers-reduced-motion: reduce)").matches));
  let lookSpeed = 1;
  let removeLookEsc = null;
  const saved = app.store && app.store.get ? app.store.get("controls", null) : null;
  if (saved && typeof saved.lookSpeed === "number") lookSpeed = clamp(saved.lookSpeed, 1, 3);

  const isWalkMode = () => !app.mode || app.mode.current === "WALK";
  const active = () => !paused && isWalkMode();

  const toast = (text) => {
    if (app.hud && typeof app.hud.toast === "function") app.hud.toast(text);
    else if (app.bus) app.bus.emit("toast", { text });
  };

  const pointer = createPointer({
    canvas, doc,
    active,
    lookSpeed: () => lookSpeed,
    look(dyaw, dpitch) { cancelWalkImpl(); pose.yaw = wrap(pose.yaw + dyaw); pose.pitch = clamp(pose.pitch + dpitch, -PITCH_LIMIT, PITCH_LIMIT); },
    wheel(dyPx, dyaw) {
      wheelV = clamp(wheelV + dyPx * WHEEL_PX_TO_MPS, -WALK_SPEED, WALK_SPEED);
      pose.yaw = wrap(pose.yaw + dyaw);
    },
    cancelWalk: () => controls.cancelWalk(),
    onLockLost() {
      if (removeLookEsc) { removeLookEsc(); removeLookEsc = null; }
      toast("Mouse released. Drag to look, click to walk.");
    },
  });

  function leaveLook() {
    if (removeLookEsc) { removeLookEsc(); removeLookEsc = null; }
    pointer.exitLook();
  }
  function toggleLook() {
    if (!active()) return;
    if (pointer.locked) { leaveLook(); return; }
    pointer.enterLook().then((ok) => {
      if (!ok) return;
      if (!active()) { pointer.exitLook(); return; }
      if (!removeLookEsc) removeLookEsc = input.pushEsc(() => { leaveLook(); return true; });
    });
  }

  input.on("Space", () => { if (active() && !(walk && walk.fade)) jmp.press(); }); // fresh keydown only (input.js drops repeats)
  input.on("KeyL", toggleLook);
  input.on("KeyG", () => { if (active()) controls.setPose(layout.spawn()); }); // respawn = setPose(layout.spawn())

  // Cancelling also drops the pending open (onArrive lives on the walk record) and starts the marker fade.
  function cancelWalkImpl() {
    if (!walk) return;
    walk.cancelled = true;
    walk = null;
    fadeOverlay.set(0);
    if (marker) marker.cancel();
  }

  function advanceWalk(dt) {
    const w = walk;
    if (w.fade) {
      const f = w.fade.step(dt);
      if (f.jump) {
        const t = w.fade.target;
        pose = { x: t.x, z: t.z, yaw: t.yaw ?? pose.yaw, pitch: pose.pitch };
        vx = vz = wheelV = 0;
        landAt(jmp.y); // the fade moves the feet to wherever the ground is at the target
      }
      fadeOverlay.set(f.alpha);
      if (f.done) finishWalk(w);
      return;
    }
    const r = w.path.step(pose, dt, collision, PLAYER_RADIUS, jmp.y);
    if (r === "arrived") finishWalk(w);
    else if (r === "stuck") { // blocked target: stop at the last free point, no open
      walk = null;
      if (marker) { marker.shake(); marker.cancel(); }
    }
  }
  function finishWalk(w) {
    walk = null;
    fadeOverlay.set(0);
    if (marker) marker.arrive();
    if (w.onArrive) w.onArrive();
  }

  // -- click-to-walk (conv. 12): ground -> walk there; place -> walk to its approach, turn, then interact.openPlace(id)
  function clickRay(ev) {
    const cam = app.three && app.three.camera;
    const r = canvas && typeof canvas.getBoundingClientRect === "function" ? canvas.getBoundingClientRect() : null;
    const w = (r && r.width) || (win && win.innerWidth) || 1280, h = (r && r.height) || (win && win.innerHeight) || 720;
    const nx = ((ev.x - ((r && r.left) || 0)) / w) * 2 - 1, ny = 1 - ((ev.y - ((r && r.top) || 0)) / h) * 2;
    const eye = cam && cam.position ? cam.position.y : EYE_HEIGHT;
    return rayFromPose(pose, eye, (cam && cam.fov) || 70, (cam && cam.aspect) || w / h, nx, ny);
  }
  function handleClick(ev) {
    if (!active()) return;
    const ae = doc && doc.activeElement; // a HUD button that kept focus would eat Space: hand it back to the game
    if (ae && typeof ae.blur === "function" && activates(ae)) ae.blur();
    cancelWalkImpl(); // a new click replaces the walk and any pending open
    const hit = pickPoint(layout, clickRay(ev));
    if (clickResolver) { // click-to-talk and friends: a consumed click starts no walk
      let used = false;
      try { used = !!clickResolver(hit, ev); } catch (err) { console.error("clickResolver threw", err); }
      if (used) return;
    }
    if (!hit) return; // sky
    if (hit.type === "place") {
      if (hit.id && layout.has(hit.id)) {
        controls.walkTo(hit.id, { onArrive: () => { const i = app.interact; if (i && typeof i.openPlace === "function") i.openPlace(hit.id); } });
      }
    } else controls.walkTo({ x: hit.x, z: hit.z });
  }
  pointer.onClick(handleClick);
  // any key cancels a walk (movement keys also do inside update)
  if (win && typeof win.addEventListener === "function") {
    win.addEventListener("keydown", (e) => {
      if (walk && !/^(Shift|Control|Alt|Meta|Space)/.test(e.code || "")) cancelWalkImpl(); // Space hops without cancelling a walk
    }, true);
    win.addEventListener("blur", () => jmp.clearBuffer());
  }

  /** Stand on the ground (or deck) under the pose: feet y from collision.groundAt, no velocity, camera snapped. */
  function landAt(y0 = 0) {
    jmp.reset(collision.groundAt(pose.x, pose.z, y0));
    eyeY = jmp.y; dip = 0;
  }
  landAt(0);
  const heightAbove = () => Math.max(0, jmp.y - collision.groundAt(pose.x, pose.z, jmp.y));

  const controls = {
    input,
    pointer,
    eyeHeight: EYE_HEIGHT,
    playerRadius: PLAYER_RADIUS,
    collision,
    setPose(p) {
      cancelWalkImpl();
      vx = vz = wheelV = 0;
      pose = { x: p.x, z: p.z, yaw: p.yaw ?? pose.yaw, pitch: clamp(p.pitch ?? 0, -PITCH_LIMIT, PITCH_LIMIT) };
      landAt(0); // never inherits a jump: feet on the ground at the new spot
    },
    /**
     * Read-only copy {x,z,yaw,pitch}. Off the flat zero ground (airborne, or standing on a deck or prop) it also carries
     * y (feet), height (feet above the ground under them) and airborne, so a pose on plain ground stays exactly the old
     * four fields. vertical() always has them.
     */
    pose() {
      const p = { ...pose };
      if (jmp.y !== 0 || !jmp.grounded) { p.y = jmp.y; p.height = heightAbove(); p.airborne = !jmp.grounded; }
      return p;
    },
    vertical: () => ({ y: jmp.y, vy: jmp.vy, height: heightAbove(), airborne: !jmp.grounded, eye: controls.cameraY() }),
    /** Camera height: smoothed feet + eye height - landing dip (reduced motion: exactly y + eyeHeight). */
    cameraY() { return (reducedMotion() ? jmp.y : eyeY) + EYE_HEIGHT - (reducedMotion() ? 0 : dip); },
    /** Press Jump (what Space does); for tests. */
    jump() { if (active() && !(walk && walk.fade)) jmp.press(); },
    /** fn(hit, ev) -> true consumes a canvas click (no walk starts). hit: {type:"place",id}|{type:"ground",x,z}|null. */
    setClickResolver(fn) { clickResolver = typeof fn === "function" ? fn : null; },
    /**
     * Straight walk with sliding (path.js), ground marker, stuck stop (> 1 s). opts.onArrive runs once on arrival.
     * Reduced motion: fade-teleport instead. Any key, wheel, drag-look, setPose, pause, mode change or new click
     * cancels it (and its onArrive).
     */
    walkTo(idOrPose, opts = {}) {
      cancelWalkImpl();
      const t = typeof idOrPose === "string" ? layout.approach(idOrPose) : idOrPose;
      const mine = { onArrive: opts.onArrive, cancelled: false };
      if (reducedMotion()) mine.fade = createFadeTeleport(t); else mine.path = createWalk(t);
      walk = mine;
      if (marker) marker.show(t.x, t.z);
      if (app.bus) app.bus.emit("walk:start", { id: typeof idOrPose === "string" ? idOrPose : null, x: t.x, z: t.z });
      return {
        cancel() { if (walk === mine) cancelWalkImpl(); },
        get active() { return walk === mine; },
      };
    },
    cancelWalk: cancelWalkImpl,
    get walking() { return !!walk; },
    /** WP7 hook: fn({x,y,event}) on a click (press+release without a drag) on the canvas, only while in WALK. */
    onClick: (fn) => pointer.onClick(fn),
    marker,
    pause() {
      paused = true;
      cancelWalkImpl();
      leaveLook();
      pointer.cancelDrag();
      jmp.clearBuffer();
      input.clear();
      input.enabled = false;
      vx = vz = wheelV = 0;
    },
    resume() { paused = false; input.enabled = true; },
    lookMode: () => pointer.locked,
    setLookSpeed(v) {
      lookSpeed = clamp(Number(v) || 1, 1, 3);
      if (app.store && app.store.set) app.store.set("controls", { lookSpeed, mode: "point" });
    },
    /** The mode machine (WP12a) calls this inside the atomic transition: leaving WALK pauses, entering resumes. */
    onMode(next) {
      cancelWalkImpl();
      jmp.clearBuffer();
      if (next === "WALK") controls.resume(); else controls.pause();
    },
    update(dt) {
      dt = clamp(Number.isFinite(dt) ? dt : 0, 0, MAX_DT);
      if (marker && dt > 0) marker.update(dt, app.three && app.three.camera); // keeps fading while paused
      if (!active()) { vx = vz = wheelV = 0; jmp.clearBuffer(); return; }
      if (dt === 0) return;
      // On the ground and idle: one step, exactly as before. In the air (or about to jump): sub-steps of at most 1/60 s.
      // Out in the land (r > 150) always sub-step, so a slope never drops the feet more than jump.js SNAP in one step.
      const land = Math.hypot(pose.x - 0, pose.z - 23) > 150;
      const n = !jmp.grounded || jmp.buffer > 0 || land ? Math.ceil(dt / MAX_SUBSTEP - 1e-9) : 1;
      for (let i = 0; i < n; i++) stepOnce(dt / n, i === 0);
    },
  };

  /** One sub-step: horizontal (keys or auto-walk), then the vertical half, then camera smoothing. */
  function stepOnce(h, first) {
    const k = (c) => (input.isDown(c) ? 1 : 0);
    const turn = k("ArrowLeft") - k("ArrowRight");
    const fwd = k("KeyW") + k("ArrowUp") - k("KeyS") - k("ArrowDown");
    const str = k("KeyD") - k("KeyA");
    if (turn) pose.yaw = wrap(pose.yaw + turn * TURN_RATE * h);
    if (first && (fwd || str || turn)) cancelWalkImpl();

    if (walk) {
      advanceWalk(h);
      if (walk && walk.fade) jmp.clearBuffer(); // a jump press during a fade is ignored
    } else {
      const air = !jmp.grounded;
      const speed = air ? airSpeed : k("ShiftLeft") || k("ShiftRight") ? RUN_SPEED : WALK_SPEED;
      if (!air) airSpeed = speed;
      const f = Math.sign(fwd), s = Math.sign(str);
      const n = Math.hypot(f, s) || 1;
      const sy = Math.sin(pose.yaw), cy = Math.cos(pose.yaw);
      // forward = (-sy, -cy), right = (cy, -sy)
      const tx = ((-sy * f + cy * s) / n) * speed;
      const tz = ((-cy * f - sy * s) / n) * speed;
      if (air) { // keep momentum: steer with tau 0.5 s, drift to a stop with tau 0.8 s
        const a = 1 - Math.exp(-h / (f || s ? AIR_TAU : AIR_DECAY_TAU));
        vx += ((f || s ? tx : 0) - vx) * a; vz += ((f || s ? tz : 0) - vz) * a;
      } else {
        const a = Math.min(1, h / ACCEL_TIME);
        if (!f && !s) { vx = vz = 0; } // let go = stop at once (also after a blur), only starting is eased
        else { vx += (tx - vx) * a; vz += (tz - vz) * a; }
      }
      wheelV *= Math.exp(-h / WHEEL_TAU);
      if (Math.abs(wheelV) < 0.01) wheelV = 0;
      const wx = -sy * wheelV, wz = -cy * wheelV;

      const dx = (vx + wx) * h, dz = (vz + wz) * h;
      if (dx || dz) {
        const r = collision.move(pose.x, pose.z, dx, dz, PLAYER_RADIUS, jmp.y);
        pose.x = r.x; pose.z = r.z;
      }
    }

    // vertical half
    const v = jmp.step(h, {
      groundY: collision.groundAt(pose.x, pose.z, jmp.y),
      held: input.isDown("Space"),
      landing: (a, b) => collision.landingOn(pose.x, pose.z, a, b),
    });
    if (v.fired && app.bus) app.bus.emit("player:jump", { y: jmp.y });
    if (v.landed !== null) {
      dip = reducedMotion() ? 0 : dipFor(v.landed);
      if (app.bus) app.bus.emit("player:land", { speed: v.landed, surface: jmp.y > collision.groundHeight(pose.x, pose.z) + 0.01 ? "wood" : "ground" });
    }
    // never wedged: after a landing, a stand on a deck edge, or a moving collider arriving, push out
    if ((v.landed !== null || collision.dynamicCount) && collision.blocked(pose.x, pose.z, PLAYER_RADIUS, jmp.y)) {
      const p = collision.escape(pose.x, pose.z, PLAYER_RADIUS, jmp.y);
      pose.x = p.x; pose.z = p.z;
    }
    // camera: exact in the air, eased over steps on the ground; the dip springs back
    if (!jmp.grounded) eyeY = jmp.y; else eyeY += (jmp.y - eyeY) * (1 - Math.exp(-h / STEP_SMOOTH_TAU));
    if (dip) { dip *= Math.exp(-h / DIP_TAU); if (dip < 1e-4) dip = 0; }
  }
  return controls;
}
