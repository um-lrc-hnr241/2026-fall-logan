// js/interact/threshold.js (R6): walk through a building's doorway to open it. Pure: no three.js, no DOM.
//   createThreshold(places, opts?) -> {update(pose, dt, state), sync(pose), modeEnter(ev), opened(id), state(), zone(id)}
// Zone per building (kind "building", plus the Sweetwater station: kind "station"; hosts and the gate have none), in face coordinates: u along the face
// from the door centre, v outward from the face. |u| <= DOOR_HALF_W, 0 <= v <= DOOR_DEPTH.
// Firing: the segment prev -> now touches the zone (NOT just the end point: at 13 m/s and dt 0.1 a frame moves
// 1.3 m, more than the 1.1 m band), the inward speed over the frame is >= MIN_INWARD, the building is armed and
// the cooldown is over. Teleports (> TELEPORT_DIST in one frame) never fire.
export const DOOR_HALF_W = 1.4;
export const DOOR_DEPTH = 1.1;
export const HYSTERESIS = 0.3;
export const MIN_INWARD = 0.5; // m/s toward the building, measured from real displacement
export const TELEPORT_DIST = 2.5;
export const AIR_MAX = 0.6; // m: feet more than this above the ground (pose.height) never open a door
export const DOOR_COOLDOWN = 1.5; // s, after a fire and after the reader closes

/** Face coordinates of (x,z) for a place {x,z,rot,d}: u along the face, v outward. */
export function faceCoords(p, x, z) {
  const nx = Math.sin(p.rot), nz = Math.cos(p.rot);
  const fx = p.x + nx * p.d / 2, fz = p.z + nz * p.d / 2;
  const dx = x - fx, dz = z - fz;
  return { u: dx * nz - dz * nx, v: dx * nx + dz * nz };
}

/** True when the closed segment a -> b ({u,v} each) touches the rectangle |u|<=hw, 0<=v<=depth (slab clipping). */
export function segmentTouchesZone(a, b, hw = DOOR_HALF_W, depth = DOOR_DEPTH) {
  let t0 = 0, t1 = 1;
  const slab = (o, d, lo, hi) => {
    if (Math.abs(d) < 1e-12) return o >= lo && o <= hi;
    let s = (lo - o) / d, e = (hi - o) / d;
    if (s > e) [s, e] = [e, s];
    t0 = Math.max(t0, s); t1 = Math.min(t1, e);
    return t0 <= t1;
  };
  return slab(a.u, b.u - a.u, -hw, hw) && slab(a.v, b.v - a.v, 0, depth);
}

/** End-point-only test (what a naive version does). Kept for the committed negative test. */
export function endPointInZone(a, b, hw = DOOR_HALF_W, depth = DOOR_DEPTH) {
  void a;
  return Math.abs(b.u) <= hw && b.v >= 0 && b.v <= depth;
}

export function createThreshold(places, opts = {}) {
  const zoneTest = opts.zoneTest || segmentTouchesZone;
  const doors = places.filter((p) => p.kind === "building" || p.kind === "station").map((p) => ({ p, armed: true }));
  let prev = null; // last sampled {x,z}
  let cooldown = 0;
  let pending = null; // id of a reader opened by the door, waiting for its close
  let stayPose = null; // pose to restore on close (a reader opened from dialogue: no teleport to the building)

  const inBand = (p, pt) => {
    const c = faceCoords(p, pt.x, pt.z);
    return Math.abs(c.u) <= DOOR_HALF_W + HYSTERESIS && c.v >= -HYSTERESIS && c.v <= DOOR_DEPTH + HYSTERESIS;
  };
  /** Take a new position sample without firing (teleport, not WALK). Doors whose band holds the point stay disarmed. */
  function sync(pose) {
    prev = { x: pose.x, z: pose.z };
    for (const d of doors) if (inBand(d.p, prev)) d.armed = false;
  }

  return {
    sync,
    cooldown: () => cooldown,
    zone: (id) => { const d = doors.find((e) => e.p.id === id); return d ? { halfW: DOOR_HALF_W, depth: DOOR_DEPTH } : null; },
    /** state: {active (WALK and no reader), walking, walkId}. Returns {fire: id|null, toast: id|null}. */
    update(pose, dt, state = {}) {
      const out = { fire: null, toast: null };
      if (!state.active) { sync(pose); return out; }
      if (!(dt > 0)) return out;
      cooldown = Math.max(0, cooldown - dt);
      const now = { x: pose.x, z: pose.z };
      const last = prev;
      prev = now;
      if (!last) { sync(pose); return out; }
      const dx = now.x - last.x, dz = now.z - last.z;
      if (Math.hypot(dx, dz) > TELEPORT_DIST) { sync(pose); return out; }
      if ((pose.height || 0) > AIR_MAX) return out; // airborne at the arc top: hopping at a door is not walking through it
      for (const d of doors) {
        if (!d.armed) { if (!inBand(d.p, now)) d.armed = true; continue; } // re-arm once clear of the band
        if (cooldown > 0) continue;
        if (state.walking && state.walkId !== d.p.id) continue;
        const nx = Math.sin(d.p.rot), nz = Math.cos(d.p.rot);
        const vin = -(dx * nx + dz * nz) / dt;
        if (vin < MIN_INWARD) continue;
        if (!zoneTest(faceCoords(d.p, last.x, last.z), faceCoords(d.p, now.x, now.z))) continue;
        d.armed = false;
        cooldown = DOOR_COOLDOWN;
        if (d.p.kind !== "station" && (d.p.status === "coming" || !d.p.href)) out.toast = d.p.id; else out.fire = d.p.id;
        return out; // one door per frame
      }
      return out;
    },
    /** A reader opened (any route: click-arrival, E, door, map "Read it", history): remember it for the push-back. */
    opened(id, opts = {}) {
      pending = id;
      stayPose = opts && opts.via === "dialogue" && opts.pose ? { x: opts.pose.x, z: opts.pose.z, yaw: opts.pose.yaw || 0, pitch: opts.pose.pitch || 0 } : null;
    },
    /**
     * Mode machine event {mode, prev}. Returns the pose to set when a reader has closed back to WALK or MAP
     * ({x,z,yaw}: the approach point facing the street, 2.5 m out is the approach itself), else null.
     */
    modeEnter(ev) {
      if (!ev || ev.mode === "READER") return null;
      const id = pending;
      const stay = stayPose;
      pending = null;
      stayPose = null;
      if (!id || (ev.mode !== "WALK" && ev.mode !== "MAP") || ev.prev !== "READER") return null;
      if (stay) { prev = { x: stay.x, z: stay.z }; return stay; }
      const p = places.find((e) => e.id === id);
      if (!p) return null;
      cooldown = DOOR_COOLDOWN;
      prev = { x: p.approach.x, z: p.approach.z };
      return { x: p.approach.x, z: p.approach.z, yaw: p.approach.yaw + Math.PI, pitch: 0 };
    },
    state: () => ({ cooldown, pending, armed: doors.filter((d) => d.armed).map((d) => d.p.id) }),
  };
}
