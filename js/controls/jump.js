// js/controls/jump.js (P3-01): the vertical half of the player, pure (no DOM, no three.js, unit-testable in node).
// createJump() owns feet height y, vertical speed vy and the jump timers; the controller feeds it the ground under the
// player each sub-step. Units: metres, seconds. Constants are exported so tests and tuning share them.
export const GRAVITY = 24; // m/s^2
export const JUMP_HEIGHT = 1.1; // m apex on flat ground
export const JUMP_SPEED = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT); // 7.27 m/s, airtime 2 v0 / g = 0.61 s
export const TERMINAL = 30; // m/s fall speed cap
export const CUT = 0.5; // releasing Space while rising multiplies vy by this once (a tap hops about 0.3 m)
export const COYOTE = 0.1; // s after walking off an edge in which a jump still fires
export const BUFFER = 0.12; // s before landing in which a press still fires on landing
export const MAX_SUBSTEP = 1 / 60; // s: the controller sub-steps update(dt) at most this long
export const SNAP = 0.35; // m: ground this far below the feet is followed (stairs, slopes); more is a fall
export const AIR_TAU = 0.5; // s: horizontal velocity chases the key target in the air
export const AIR_DECAY_TAU = 0.8; // s: and decays to 0 with no key held
export const DIP_MAX = 0.12; // m: landing camera dip cap
export const DIP_PER_SPEED = 0.012;
export const DIP_TAU = 0.12; // s
export const STEP_SMOOTH_TAU = 0.08; // s: camera follows a step in y (deck, snap) with this exponential

/** Camera dip in metres for a landing at `speed` m/s (0 when reduced motion). */
export const dipFor = (speed) => Math.min(DIP_MAX, DIP_PER_SPEED * Math.max(0, speed));

export function createJump() {
  const s = { y: 0, vy: 0, grounded: true, coyote: COYOTE, buffer: 0, cut: false, jumped: false };
  const out = { fired: false, landed: null }; // reused: no allocation in the sub-step loop

  return {
    get y() { return s.y; },
    get vy() { return s.vy; },
    get grounded() { return s.grounded; },
    get airborne() { return !s.grounded; },
    get buffer() { return s.buffer; },
    get coyote() { return s.coyote; },
    /** A fresh keydown (never a held key or auto-repeat). */
    press() { s.buffer = BUFFER; },
    /** Pause, mode change, blur: forget a pending press. Airborne state stays frozen and resumes. */
    clearBuffer() { s.buffer = 0; },
    /** setPose / respawn: stand on the ground at height y. */
    reset(y = 0) { s.y = y; s.vy = 0; s.grounded = true; s.coyote = COYOTE; s.buffer = 0; s.cut = false; s.jumped = false; },
    /**
     * Advance h seconds (h <= MAX_SUBSTEP for the documented accuracy; any h works).
     * ctx: {groundY: surface height under the player, held: Space is down, landing?(yPrev, yNew) -> surface|null}.
     * Returns a shared object {fired: bool, landed: fall speed (m/s) | null}; read it before the next call.
     */
    step(h, ctx) {
      out.fired = false; out.landed = null;
      const groundY = ctx.groundY;
      if (!Number.isFinite(s.y) || s.y < groundY - 50) { s.y = groundY; s.vy = 0; s.grounded = true; }
      // a press fires from the ground or inside the coyote window; a landing step never fires (no double fire)
      if (s.buffer > 0 && (s.grounded || (s.coyote > 0 && !s.cut && s.vy <= 0 && !s.jumped))) {
        s.vy = JUMP_SPEED; s.grounded = false; s.buffer = 0; s.coyote = 0; s.cut = false; s.jumped = true;
        out.fired = true;
      } else if (s.buffer > 0) s.buffer = Math.max(0, s.buffer - h);
      if (s.grounded) {
        s.coyote = COYOTE;
        s.jumped = false;
        if (groundY >= s.y - SNAP) s.y = groundY; // follow stairs and slopes (up is already limited by groundAt)
        else { s.grounded = false; s.vy = 0; } // ground dropped away: fall, coyote starts counting
        if (s.grounded) return out;
      } else if (!out.fired) s.coyote -= h;
      // air: exact constant-acceleration step, so the apex does not depend on h
      if (s.vy > 0 && !ctx.held && !s.cut) { s.vy *= CUT; s.cut = true; }
      const yPrev = s.y;
      const vNew = Math.max(-TERMINAL, s.vy - GRAVITY * h);
      const yNew = yPrev + ((s.vy + vNew) / 2) * h;
      if ((s.vy + vNew) / 2 <= 0) {
        const hit = ctx.landing ? ctx.landing(yPrev, yNew) : (yNew <= groundY ? groundY : null);
        if (hit !== null && hit !== undefined) {
          out.landed = Math.max(0, -vNew);
          s.y = hit; s.vy = 0; s.grounded = true; s.coyote = COYOTE; s.cut = false;
          return out;
        }
      }
      s.y = yNew; s.vy = vNew;
      return out;
    },
  };
}
