// js/train/controller.js (P3-12): the Sweetwater train, pure logic (no three, no DOM, no clock, no randomness).
// States: idle -> approach -> dwell -> depart -> idle (a call), idle -> pass -> idle (the far ambient pass), pass -> fade -> idle.
// Time only moves through update(dt); every step is cut into sub-steps of at most 0.05 s, so the result does not depend on the frame size.
// The consist travels in the +s direction (north to south, as the town section of the line is laid out) and stops with its CENTRE
// at the platform centre (stopS). Speed is always min(planned, sqrt(2 a gap)): the same braking curve serves the platform stop
// and the yield rule (a player on the rails ahead of the nose: stop at least STOP_SHORT metres short, resume when clear).
// Events (bus): train:call, train:approach, train:arrived, train:departing, train:gone (once each per call); train:board on E at a
// waiting train; ambient:cue {cue: whistle|brake|bell|clatter, x, z, reason?} for sound and captions.

export const CAR_LENS = Object.freeze([9.2, 5.2, 12, 12]); // loco 4-4-0, tender, two coaches (front to back)
export const CAR_IDS = Object.freeze(["loco", "tender", "coach1", "coach2"]);
export const CAR_GAP = 0.6;
export const HALF_W = 1.4; // body is 2.8 m wide
export const INFLATE = 0.5; // collider padding
export const RAIL_CLEAR = 2.4; // a player this close to the centreline is "on the rails"
export const STOP_SHORT = 6.5; // metres of nose clearance kept from a player on the rails (the spec's 6 m plus a margin)
export const LOOKAHEAD_PAD = 8;
export const E_DECEL = 25; // hard limit when a speed limit drops faster than the service curve
export const STEP_MAX = 0.05;
export const TABLE_STEP = 2;

export const CONSIST_LEN = CAR_LENS.reduce((a, b) => a + b, 0) + CAR_GAP * (CAR_LENS.length - 1);
/** Centre of each car along the consist, in metres from the consist centre (front is +). */
export const CAR_OFFSETS = (() => {
  let u = CONSIST_LEN / 2;
  return CAR_LENS.map((len) => { const c = u - len / 2; u -= len + CAR_GAP; return c; });
})();

/** A track {length, sample(s) -> {x,y,z}} from a plain polyline of [x,z] points (what biome.js builds from trackPath). */
export function polyTrack(poly, step = 5, y = 0.15) {
  const cum = [0];
  for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const length = cum[cum.length - 1];
  return {
    length, step,
    sample(s) {
      const t = Math.max(0, Math.min(length, s));
      let lo = 0, hi = cum.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= t) lo = m; else hi = m; }
      const u = cum[hi] > cum[lo] ? (t - cum[lo]) / (cum[hi] - cum[lo]) : 0;
      return { x: poly[lo][0] + (poly[hi][0] - poly[lo][0]) * u, y, z: poly[lo][1] + (poly[hi][1] - poly[lo][1]) * u };
    },
  };
}

/** Arc length where the line reaches z (bisection; the town section runs straight south, so z only grows there). */
export function arcAtZ(track, z) {
  let lo = 0, hi = track.length;
  for (let s = 0; s <= track.length; s += 5) if (track.sample(s).z >= z) { hi = s; lo = Math.max(0, s - 5); break; }
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (track.sample(m).z >= z) hi = m; else lo = m; }
  return hi;
}

/**
 * opts: {track, stopS (arc length of the platform centre), platform {x,z} centre, fogFar() -> m, emit(name, payload), collide?,
 *  spawnS? (fixed entry for a visiting halt), idPrefix? (collider namespace), cfg {dwell, leave, passEvery, passFar, passNear, cruise}}.
 */
export function createTrainController(opts) {
  const { track, stopS, emit = () => {}, collide = null } = opts;
  const cfg = { dwell: 60, leave: 40, passEvery: 240, passFar: 150, passNear: 40, passSpeed: 20, departSpeed: 24, accel: 3, ...(opts.cfg || {}) };
  const fogFar = typeof opts.fogFar === "function" ? opts.fogFar : () => 320;
  const plat = opts.platform;
  const len = track.length;

  // 1 table of the whole line, every TABLE_STEP metres
  const n = Math.floor(len / TABLE_STEP) + 1;
  const tx = new Float32Array(n), ty = new Float32Array(n), tz = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = track.sample(i * TABLE_STEP); tx[i] = p.x; ty[i] = p.y; tz[i] = p.z; }
  const clampI = (i) => Math.max(0, Math.min(n - 1, i));
  function at(s, out) {
    const f = Math.max(0, Math.min(n - 1, s / TABLE_STEP)), i = Math.min(n - 2, Math.floor(f)), u = f - i;
    out.x = tx[i] + (tx[i + 1] - tx[i]) * u; out.y = ty[i] + (ty[i + 1] - ty[i]) * u; out.z = tz[i] + (tz[i + 1] - tz[i]) * u;
    const a = clampI(Math.round(f) - 1), b = clampI(Math.round(f) + 1);
    out.h = Math.atan2(tx[b] - tx[a], tz[b] - tz[a]); // heading: local +z of the car points along the line
    return out;
  }
  const _p = { x: 0, y: 0, z: 0, h: 0 }, _q = { x: 0, y: 0, z: 0, h: 0 };

  const st = {
    state: "idle", s: 0, v: 0, cruise: 20, aBrake: 5, dwellT: 0, passT: 0, fadeT: 0, fade: 0, braked: false, yielding: false, blockedS: Infinity,
    spawnDist: 0, spawnS: 0, lastCall: null, checkT: 0, lineDist: Infinity, calls: 0,
  };
  const cars = CAR_IDS.map(() => ({ x: 0, y: 0, z: 0, h: 0 }));
  const boxes = CAR_IDS.map((id, i) => ({ id: `${opts.idPrefix || "train"}-${id}`, cx: 0, cz: 0, rot: 0, hw: HALF_W + INFLATE, hd: CAR_LENS[i] / 2 + INFLATE, shape: { kind: "rect", cx: 0, cz: 0, rot: 0, hw: HALF_W + INFLATE, hd: CAR_LENS[i] / 2 + INFLATE } }));
  let boxesOn = false;
  const cue = (name, extra) => emit("ambient:cue", { cue: name, x: cars[0].x, z: cars[0].z, ...extra });

  function placeCars() {
    for (let i = 0; i < cars.length; i++) {
      at(st.s + CAR_OFFSETS[i], _p);
      const c = cars[i];
      c.x = _p.x; c.y = _p.y; c.z = _p.z; c.h = _p.h;
      const b = boxes[i];
      b.cx = c.x; b.cz = c.z; b.rot = c.h;
    }
    if (collide) {
      for (let i = 0; i < boxes.length; i++) { const b = boxes[i], sh = b.shape; sh.cx = b.cx; sh.cz = b.cz; sh.rot = b.rot; if (boxesOn) collide.update(b.id, sh); else collide.addDynamic(b.id, sh); }
      boxesOn = true;
    }
  }
  function dropBoxes() {
    if (collide && boxesOn) for (const b of boxes) collide.remove(b.id);
    boxesOn = false;
  }

  /** Player inside any car's oriented box (the hard backstop test). */
  function insideBox(x, z, pad = 0) {
    for (const b of boxes) {
      const dx = x - b.cx, dz = z - b.cz, s = Math.sin(b.rot), c = Math.cos(b.rot);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) <= b.hw + pad && Math.abs(lz) <= b.hd + pad) return true;
    }
    return false;
  }

  /** Arc length of the first point of the line within RAIL_CLEAR of the player, searching [from, to]; Infinity when clear. */
  function railHit(px, pz, from, to) {
    const i0 = clampI(Math.floor(from / TABLE_STEP)), i1 = clampI(Math.ceil(to / TABLE_STEP));
    for (let i = i0; i < i1; i++) {
      const ax = tx[i], az = tz[i], bx = tx[i + 1], bz = tz[i + 1], ex = bx - ax, ez = bz - az;
      const u = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez || 1)));
      if (Math.hypot(px - ax - ex * u, pz - az - ez * u) < RAIL_CLEAR) return Math.max(from, (i + u) * TABLE_STEP - 1);
    }
    return Infinity;
  }
  /** Distance from a point to the whole line (every table segment). */
  function lineDistance(px, pz) {
    let best = Infinity;
    for (let i = 0; i < n - 1; i++) {
      const ax = tx[i], az = tz[i], ex = tx[i + 1] - ax, ez = tz[i + 1] - az;
      const u = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez || 1)));
      const d = Math.hypot(px - ax - ex * u, pz - az - ez * u);
      if (d < best) best = d;
    }
    return best;
  }

  function reset() { st.state = "idle"; st.v = 0; st.fade = 0; st.fadeT = 0; st.dwellT = 0; st.passT = 0; st.yielding = false; st.blockedS = Infinity; dropBoxes(); }

  /** Where a called train enters: the first point up the line whose nose is at least fogFar + 20 m (and the platform's reach) away. */
  function spawnFor(pose) {
    const need = fogFar() + 20;
    const half = CONSIST_LEN / 2;
    let s = stopS;
    for (; s > 0; s -= TABLE_STEP) {
      at(s + half, _p);
      const dp = Math.hypot(_p.x - plat.x, _p.z - plat.z), dq = pose ? Math.hypot(_p.x - pose.x, _p.z - pose.z) : Infinity;
      if (dp >= need + 18 && dq >= need) break;
    }
    return Math.max(0, s);
  }

  function call(pose) {
    if (st.state === "approach" || st.state === "depart") return false;
    if (st.state === "dwell") return board();
    if (st.state === "pass" || st.state === "fade") reset(); // a call cancels the far pass at once
    const s0 = opts.spawnS ?? spawnFor(pose);
    const arc = stopS - s0;
    st.s = s0; st.spawnS = s0; st.state = "approach"; st.v = 0; st.braked = false; st.dwellT = 0; st.calls++;
    st.cruise = Math.max(20, Math.min(55, arc / 6));
    const brakeLen = Math.max(40, arc * 0.4);
    st.aBrake = Math.max(3, (st.cruise * st.cruise) / (2 * brakeLen));
    st.v = st.cruise;
    placeCars();
    at(st.s + CONSIST_LEN / 2, _p);
    st.spawnDist = pose ? Math.hypot(_p.x - pose.x, _p.z - pose.z) : Math.hypot(_p.x - plat.x, _p.z - plat.z);
    st.fresh = true; // train:approach goes out on the first step
    emit("train:call", { s: s0 });
    cue("whistle", { reason: "call" });
    return true;
  }
  function board() { if (st.state !== "dwell") return false; emit("train:board", { stop: "sweetwater" }); return true; }

  /** One sub-step of motion. target = the platform stop (approach), limit by the player on the rails. */
  function move(h, pose, planned, gapStop) {
    const nose = st.s + CONSIST_LEN / 2;
    // yield: the line ahead of the nose, as far as the braking distance plus a margin
    const win = (st.v * st.v) / (2 * st.aBrake) + STOP_SHORT + LOOKAHEAD_PAD;
    let vObs = Infinity;
    st.blockedS = pose ? railHit(pose.x, pose.z, nose - 1, nose + win) : Infinity;
    if (st.blockedS !== Infinity) vObs = Math.sqrt(2 * st.aBrake * Math.max(0, st.blockedS - STOP_SHORT - nose));
    const yielding = vObs < planned;
    if (yielding && !st.yielding) cue("whistle", { reason: "mind" });
    st.yielding = yielding;
    const vt = Math.min(planned, vObs);
    st.v = st.v > vt ? Math.max(vt, st.v - E_DECEL * h) : Math.min(vt, st.v + cfg.accel * h);
    let ds = st.v * h;
    if (gapStop !== undefined && ds > gapStop) ds = Math.max(0, gapStop);
    if (st.blockedS !== Infinity) ds = Math.min(ds, Math.max(0, st.blockedS - STOP_SHORT - nose)); // never past the stop-short point
    st.s += ds;
  }

  function sub(h, pose, rail) {
    switch (st.state) {
      case "approach": {
        if (st.fresh) { st.fresh = false; emit("train:approach", { s: st.s }); cue("clatter", {}); }
        const gap = stopS - st.s;
        const planned = Math.min(st.cruise, Math.sqrt(2 * st.aBrake * Math.max(0, gap)));
        if (!st.braked && planned < st.cruise - 1e-6) { st.braked = true; cue("brake", {}); }
        move(h, rail, planned, gap);
        if (stopS - st.s < 0.01 && st.blockedS === Infinity) {
          st.s = stopS; st.v = 0; st.state = "dwell"; st.dwellT = 0;
          placeCars();
          emit("train:arrived", { s: st.s }); cue("bell", {});
        }
        break;
      }
      case "dwell": {
        st.dwellT += h;
        const away = pose ? Math.hypot(pose.x - plat.x, pose.z - plat.z) : Infinity;
        if (st.dwellT >= cfg.dwell || away > cfg.leave) { st.state = "depart"; st.v = 0; emit("train:departing", {}); cue("whistle", { reason: "leave" }); }
        break;
      }
      case "depart": {
        move(h, rail, cfg.departSpeed, undefined);
        at(st.s - CONSIST_LEN / 2, _p); // the tail
        const dTail = Math.hypot(_p.x - plat.x, _p.z - plat.z);
        if (dTail >= fogFar() + 20 || st.s - CONSIST_LEN / 2 >= len) { reset(); emit("train:gone", {}); }
        break;
      }
      case "pass": {
        move(h, rail, cfg.passSpeed, undefined);
        if (st.s - CONSIST_LEN / 2 >= len) reset();
        break;
      }
      case "fade": {
        move(h, rail, cfg.passSpeed, undefined);
        st.fadeT += h; st.fade = Math.min(1, st.fadeT / 1.5);
        if (st.fadeT >= 1.5 || st.s - CONSIST_LEN / 2 >= len) reset();
        break;
      }
      default: break;
    }
  }

  /** Per-frame. ctx {pose {x,z}, mode}. The world only calls it in WALK and RIDE, but a direct caller in MAP or READER is ignored too. */
  function update(dt, ctx = {}) {
    if (!(dt > 0)) return;
    const mode = ctx.mode || "WALK";
    if (mode !== "WALK" && mode !== "RIDE") return;
    const pose = ctx.pose || null, rail = ctx.rail || pose; // rail: who the yield rule watches (tests may stand in a ghost: the walkable area ends at the platform)
    let left = dt;
    while (left > 1e-9) {
      const h = Math.min(STEP_MAX, left);
      left -= h;
      st.checkT += h;
      if (st.state === "idle") {
        st.passT += h;
        if (st.passT >= cfg.passEvery && pose && st.checkT >= 0.5) {
          st.checkT = 0;
          st.lineDist = lineDistance(pose.x, pose.z);
          if (st.lineDist >= cfg.passFar) { st.state = "pass"; st.s = -CONSIST_LEN / 2; st.v = cfg.passSpeed; st.passT = 0; placeCars(); }
        }
      } else if (st.state === "pass" && pose && st.checkT >= 0.25) {
        st.checkT = 0;
        st.lineDist = lineDistance(pose.x, pose.z);
        if (st.lineDist < cfg.passNear) { st.state = "fade"; st.fadeT = 0; }
      }
      if (st.state !== "idle") { sub(h, pose, rail); if (st.state !== "idle") placeCars(); }
    }
  }

  return {
    call, board, update, insideBox, lineDistance, reset,
    restartDwell: () => { st.dwellT = 0; },
    /** Prompt wording: "call" (idle or a far pass), "board" (waiting), null (arriving or leaving). */
    promptKind: () => (st.state === "idle" || st.state === "pass" || st.state === "fade" ? "call" : st.state === "dwell" ? "board" : null),
    cars, boxes, at,
    get visible() { return st.state !== "idle"; },
    get fade() { return st.fade; },
    state: () => ({ state: st.state, s: st.s, v: st.v, stopS, spawnS: st.spawnS, spawnDist: st.spawnDist, cruise: st.cruise, yielding: st.yielding, dwellT: st.dwellT, passT: st.passT, calls: st.calls,
      centre: { x: at(st.s, _q).x, z: _q.z }, cars: cars.map((c) => ({ ...c })), boxes: boxes.length }),
  };
}
