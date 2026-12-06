// js/controls/path.js (WP7): click-to-walk maths, pure (no three.js, no DOM) so node can test it.
//   createWalk(target)        straight walk with wall sliding (collision.move), stuck stop, then a turn to the target yaw
//   createFadeTeleport(target) reduced-motion variant: fade out, jump at black, fade in (0.3 s total)
//   rayFromPose / pickPoint    screen click -> ray from the camera pose -> place footprint or ground point
//   isClick                    click vs drag threshold (same 4 px as pointer.js)
// Coordinates (master conv. 8): +z south, +x east; yaw 0 looks -z; forward = (-sin yaw, -cos yaw); yaw > 0 turns left.
// A* is cut (master cut list 1): a blocked target stops at the last free point.
import { PLAYER_RADIUS } from "../world/layout.js";

export const AUTO_SPEED = 10; // m/s cruise (single source of truth; controller.js re-exports it)
export const AUTO_ACCEL = 30; // m/s^2 ease-in
export const AUTO_DECEL = 25; // m/s^2 ease-out (stopping limit sqrt(2 * decel * remaining))
export const AUTO_START_FRAC = 0.25; // start at 25 percent of cruise so the first frame is not a dead stop
export const AUTO_MIN_SPEED = 1.5; // floor so the walk still reaches ARRIVE_DIST
export const ARRIVE_DIST = 0.15;
export const STUCK_SECONDS = 1;
export const DETOUR_SECONDS = 4; // longest total sidestep round an obstacle before the walk gives up
export const FACE_RATE = 6; // rad/s: turning toward the walking direction
export const TURN_RATE = 4; // rad/s: turning to the target yaw after arrival
export const CLICK_THRESHOLD_PX = 4;
export const FADE_SECONDS = 0.15; // out, and again in
export const PICK_MARGIN = 0.0; // metres a footprint is grown by when picking

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const wrapAngle = (a) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

/** True when a press that moved (dx,dy) px is still a click. Matches pointer.js (> 4 px is a drag). */
export function isClick(dx, dy, threshold = CLICK_THRESHOLD_PX) {
  return Math.hypot(dx, dy) <= threshold;
}

/**
 * A straight walk. step(pose, dt, collision, radius, y) mutates pose {x,z,yaw} and returns
 * "walking" | "arrived" | "stuck". On arrival with a target yaw it keeps returning "walking" until the turn is done.
 */
export function createWalk(target, opts = {}) {
  const speed = opts.speed ?? AUTO_SPEED;
  const stuckAfter = opts.stuckSeconds ?? STUCK_SECONDS;
  let stuck = 0;
  let v = speed * AUTO_START_FRAC;
  let phase = "move";
  let best = Infinity; // closest distance to the target so far (stuck only clears on progress)
  let side = 0; // detour side (+1 / -1) while a flat face blocks the straight line; 0 = none yet
  let detour = 0; // seconds spent detouring (capped by DETOUR_SECONDS, then it counts as stuck)
  return {
    target: { x: target.x, z: target.z, yaw: target.yaw },
    get phase() { return phase; },
    step(pose, dt, collision, radius = PLAYER_RADIUS, y = 0) {
      if (phase === "move") {
        const dx = target.x - pose.x, dz = target.z - pose.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= ARRIVE_DIST) phase = "turn";
        else {
          v = Math.min(speed, v + AUTO_ACCEL * dt);
          const sp = Math.max(Math.min(v, Math.sqrt(2 * AUTO_DECEL * dist)), Math.min(AUTO_MIN_SPEED, speed));
          const step = Math.min(dist, sp * dt);
          let r = collision.move(pose.x, pose.z, (dx / dist) * step, (dz / dist) * step, radius, y);
          const moved = Math.hypot(r.x - pose.x, r.z - pose.z);
          if (moved < step * 0.2 && detour < DETOUR_SECONDS) { // head-on against a flat face (trough, deck edge): step sideways round it
            for (const s of side ? [side, -side] : [1, -1]) {
              const r2 = collision.move(pose.x, pose.z, (-dz / dist) * step * s, (dx / dist) * step * s, radius, y);
              const m2 = Math.hypot(r2.x - pose.x, r2.z - pose.z);
              if (m2 >= step * 0.5) { r = r2; side = s; detour += dt; break; }
            }
          }
          pose.x = r.x; pose.z = r.z;
          const want = Math.atan2(-dx, -dz);
          pose.yaw = wrapAngle(pose.yaw + clamp(wrapAngle(want - pose.yaw), -FACE_RATE * dt, FACE_RATE * dt));
          if (dist - best > -step * 0.2) stuck += dt; else { stuck = 0; best = dist; } // only real progress toward the target clears it
          if (stuck >= stuckAfter) return "stuck"; // blocked target: stop at the last free point
          return "walking";
        }
      }
      // turn phase
      if (target.yaw === undefined) return "arrived";
      const d = wrapAngle(target.yaw - pose.yaw);
      if (Math.abs(d) <= 1e-3) { pose.yaw = wrapAngle(target.yaw); return "arrived"; }
      pose.yaw = wrapAngle(pose.yaw + clamp(d, -TURN_RATE * dt, TURN_RATE * dt));
      if (Math.abs(wrapAngle(target.yaw - pose.yaw)) <= 1e-3) { pose.yaw = wrapAngle(target.yaw); return "arrived"; }
      return "walking";
    },
  };
}

/**
 * Reduced motion: fade to black, jump, fade back. step(dt) returns {alpha, jump, done}; `jump` is true on the one
 * step where the caller must setPose(target).
 */
export function createFadeTeleport(target, seconds = FADE_SECONDS) {
  let t = 0;
  let jumped = false;
  return {
    target: { x: target.x, z: target.z, yaw: target.yaw },
    step(dt) {
      t += dt;
      let jump = false;
      if (!jumped && t >= seconds) { jumped = true; jump = true; }
      const alpha = t < seconds ? t / seconds : clamp(1 - (t - seconds) / seconds, 0, 1);
      return { alpha, jump, done: t >= seconds * 2 };
    },
  };
}

// ---- picking -------------------------------------------------------------------------------------------------

/**
 * Camera ray for a click. pose {x,z,yaw,pitch}, eye height (m), vertical fov (deg), aspect (w/h),
 * nx,ny in NDC (-1..1, +y up). Matches THREE rotation order YXZ with rotation.x = pitch.
 */
export function rayFromPose(pose, eye, fovDeg, aspect, nx, ny) {
  const th = Math.tan((fovDeg * Math.PI) / 360);
  const cx = nx * th * aspect, cy = ny * th; // camera space: x right, y up, -z forward
  const cp = Math.cos(pose.pitch || 0), sp = Math.sin(pose.pitch || 0);
  // pitch about x: (cx, cy, -1) -> (cx, cy*cp + sp, -cy*sp... ) computed explicitly
  const px = cx, py = cy * cp + sp, pz = -(cp - cy * sp);
  const cyw = Math.cos(pose.yaw), syw = Math.sin(pose.yaw);
  // yaw about y: x' = x*cos + z*sin, z' = -x*sin + z*cos
  const dx = px * cyw + pz * syw, dz = -px * syw + pz * cyw;
  const len = Math.hypot(dx, py, dz);
  return { o: { x: pose.x, y: eye, z: pose.z }, d: { x: dx / len, y: py / len, z: dz / len } };
}

/**
 * Ray vs the ground. Without `groundHeight` it is the plane y = 0 (the town is flat). With `groundHeight(x,z)` the ray is
 * marched along the heightfield (4 m steps, then 24 bisections). Returns {t,x,z,y} or null (sky / looking up).
 */
export function intersectGround(ray, groundHeight = null, maxT = 2500) {
  if (!groundHeight) {
    if (ray.d.y >= -1e-4) return null;
    const t = -ray.o.y / ray.d.y;
    return { t, x: ray.o.x + ray.d.x * t, z: ray.o.z + ray.d.z * t, y: 0 };
  }
  const f = (t) => ray.o.y + ray.d.y * t - groundHeight(ray.o.x + ray.d.x * t, ray.o.z + ray.d.z * t);
  let a = 0;
  if (f(0) <= 0) return null; // the eye is under the ground
  for (let b = 4; a < maxT; a = b, b += 4) {
    if (f(b) > 0) continue;
    let lo = a, hi = b;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
    const t = (lo + hi) / 2, x = ray.o.x + ray.d.x * t, z = ray.o.z + ray.d.z * t;
    return { t, x, z, y: groundHeight(x, z) };
  }
  return null;
}

function slab(o, d, lo, hi, iv) {
  if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
  let a = (lo - o) / d, b = (hi - o) / d;
  if (a > b) [a, b] = [b, a];
  iv.t0 = Math.max(iv.t0, a); iv.t1 = Math.min(iv.t1, b);
  return iv.t0 <= iv.t1;
}

/** Ray vs an upright box/cylinder, y in [y0,y1]. shape: {cx,cz,rot,hw,hd} or {cx,cz,r}. Returns entry t or null. */
export function rayHitSolid(ray, shape, y0, y1, margin = 0) {
  const iv = { t0: 0, t1: Infinity };
  if (!slab(ray.o.y, ray.d.y, y0, y1, iv)) return null;
  const rx = ray.o.x - shape.cx, rz = ray.o.z - shape.cz;
  if (shape.r !== undefined) {
    const r = shape.r + margin;
    const a = ray.d.x ** 2 + ray.d.z ** 2, b = 2 * (rx * ray.d.x + rz * ray.d.z), c = rx * rx + rz * rz - r * r;
    if (a < 1e-12) { if (c > 0) return null; }
    else {
      const disc = b * b - 4 * a * c;
      if (disc < 0) return null;
      const s = Math.sqrt(disc);
      iv.t0 = Math.max(iv.t0, (-b - s) / (2 * a)); iv.t1 = Math.min(iv.t1, (-b + s) / (2 * a));
    }
  } else {
    const s = Math.sin(shape.rot), co = Math.cos(shape.rot);
    const lo = { x: rx * co - rz * s, z: rx * s + rz * co }; // same local frame as layout.distanceToCollider
    const ld = { x: ray.d.x * co - ray.d.z * s, z: ray.d.x * s + ray.d.z * co };
    if (!slab(lo.x, ld.x, -shape.hw - margin, shape.hw + margin, iv)) return null;
    if (!slab(lo.z, ld.z, -shape.hd - margin, shape.hd + margin, iv)) return null;
  }
  return iv.t0 <= iv.t1 && iv.t1 > 0 ? iv.t0 : null;
}

/** Nearest place whose footprint the ray enters: {id, t} or null. Arch: its two posts plus the lintel. */
export function pickPlace(layout, ray, margin = PICK_MARGIN) {
  const cols = layout.colliders();
  let best = null;
  const offer = (id, t) => { if (t !== null && (!best || t < best.t)) best = { id, t }; };
  for (const p of layout.places()) {
    if (p.kind === "host") { offer(p.id, rayHitSolid(ray, { cx: p.x, cz: p.z, r: p.r }, 0, p.h, margin)); continue; }
    const posts = cols.filter((c) => c.id.startsWith(p.id + ":post"));
    if (posts.length) {
      for (const c of posts) offer(p.id, rayHitSolid(ray, c, 0, p.h, margin));
      offer(p.id, rayHitSolid(ray, { cx: p.x, cz: p.z, rot: p.rot, hw: p.w / 2, hd: p.d / 2 }, Math.max(0, p.h - 1), p.h, margin));
      continue;
    }
    offer(p.id, rayHitSolid(ray, { cx: p.x, cz: p.z, rot: p.rot, hw: p.w / 2, hd: p.d / 2 }, 0, p.h, margin));
  }
  return best;
}

/** Clamp (x,z) to the player area: the OLD box (shrunk by r) or the radial limit of the world object. */
export function clampToArea(area, x, z, m = PLAYER_RADIUS) {
  if (area.x && area.z) return { x: clamp(x, area.x[0] + m, area.x[1] - m), z: clamp(z, area.z[0] + m, area.z[1] - m) };
  if (!Number.isFinite(area.limit)) { const [bx, bz] = [area.town.x, area.town.z]; return { x: clamp(x, bx[0] + m, bx[1] - m), z: clamp(z, bz[0] + m, bz[1] - m) }; }
  const o = area.origin || [0, 23], dx = x - o[0], dz = z - o[1], d = Math.hypot(dx, dz), lim = area.limit - m;
  return d <= lim ? { x, z } : { x: o[0] + (dx / d) * lim, z: o[1] + (dz / d) * lim };
}

/**
 * What did a click at this ray mean? -> {type:"place", id} | {type:"ground", x, z} | null (sky).
 * The nearest of place hit and ground hit wins. Ground hits ride the heightfield (area.groundHeight, when given) and
 * are clamped to the PLAYER area (layout.playerArea(): the town box while the radial limit flag is off, else the limit),
 * no longer to the old box alone.
 */
export function pickPoint(layout, ray, area = layout.playerArea()) {
  const place = pickPlace(layout, ray);
  const g = intersectGround(ray, area.groundHeight || null);
  if (place && (!g || place.t <= g.t)) return { type: "place", id: place.id };
  if (!g) return null;
  return { type: "ground", ...clampToArea(area, g.x, g.z) };
}
