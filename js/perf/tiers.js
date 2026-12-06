// js/perf/tiers.js (WP13, plan 07): pick the start tier, apply a tier, and the frame-time probe that steps it down.
// Start tier: ?tier= wins (test override, pins the tier: no auto step-down), then ?quality= / localStorage
// 'logan3d.quality' (also pinned), then gate.js's GPU guess in LOGAN_CAPS.startTier (auto), else high.
// Tier fan-out: applyTier sets the pixel ratio here and calls app.world.setTier(name) ONCE; town.js forwards it to
// lighting (fog far, shadows, point lights), the biome and, when they land, the crowd and ambient modules
// (add them inside world.setTier, not here). Listeners that are not part of the world use bus 'perf:tier'.
// Fog numbers live in js/style/lighting.js and are not changed by this module.
export const TIER_ORDER = Object.freeze(["low", "medium", "high"]);
const ok = (t) => TIER_ORDER.includes(t);

/** -> {tier, pinned}. caps = window.LOGAN_CAPS (may be missing). */
export function pickTier(search, caps = {}, store = null) {
  const q = new URLSearchParams(search);
  for (const t of [q.get("tier"), q.get("quality"), store]) if (ok(t)) return { tier: t, pinned: true };
  return { tier: ok(caps.startTier) ? caps.startTier : "high", pinned: false };
}

/** Pixel ratio per tier (plan 07 table): High min(dpr, 1.5), Medium 1, Low 0.75. */
export const pixelRatio = (tier, dpr = 1) => (tier === "low" ? 0.75 : tier === "medium" ? 1 : Math.min(dpr || 1, 1.5));
/** Terrain chunks (P3-10a, js/world/chunks.js): chunkRadius = chunks (128 m) loaded around the player (Chebyshev);
 *  lod = grid segments per chunk side for ring 0 (within 1 chunk), ring 1 (within 3), ring 2 (beyond). */
export const CHUNK_TIERS = Object.freeze({
  high: Object.freeze({ chunkRadius: 6, lod: Object.freeze([64, 32, 16]) }),
  medium: Object.freeze({ chunkRadius: 5, lod: Object.freeze([32, 16, 8]) }),
  low: Object.freeze({ chunkRadius: 4, lod: Object.freeze([16, 8, 4]) }),
});
export const chunkSettings = (tier) => CHUNK_TIERS[ok(tier) ? tier : "high"];
export const lower = (tier) => TIER_ORDER[Math.max(0, TIER_ORDER.indexOf(tier) - 1)];

export function applyTier(app, tier, dpr = 1) {
  const r = app.three && app.three.renderer;
  if (r) r.setPixelRatio(pixelRatio(tier, dpr)); // setPixelRatio re-sizes the drawing buffer itself
  if (app.world && app.world.setTier) app.world.setTier(tier);
  if (app.bus) app.bus.emit("perf:tier", { tier });
}

export const PROBE = Object.freeze({ skip: 30, startN: 90, startMs: 22, windowMs: 3000, runMs: 28, maxDrops: 2, slowMs: 50, slowFor: 5000 });

const median = (a) => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * createProbe({tier, pinned, onDrop(next, prev), onSlow()}) -> {feed(ms), tier, avgMs, medianMs, drops, slow, state()}
 * Start check: skip 30 frames (shader compile), median of the next 90 > 22 ms -> one tier down.
 * Then tumbling 3 s windows: median > 28 ms -> one tier down. Hysteresis: every drop starts a fresh window, so one
 * slow stretch costs at most one tier per 3 s; at most 2 drops a session; never raises. On Low, medians > 50 ms for
 * 5 s set `slow` (main shows the "open the archive" note, never a redirect). A pinned tier never drops.
 */
export function createProbe({ tier = "high", pinned = false, onDrop = () => {}, onSlow = () => {} } = {}) {
  const P = PROBE, win = [];
  let seen = 0, sum = 0, slowMs = 0, started = false;
  const p = {
    tier, pinned, drops: 0, avgMs: 0, medianMs: 0, slow: false,
    feed(ms) {
      if (!(ms > 0)) return p;
      p.avgMs = p.avgMs ? p.avgMs + (ms - p.avgMs) * 0.05 : ms;
      if (++seen <= P.skip) return p;
      win.push(ms); sum += ms;
      if (started ? sum < P.windowMs : win.length < P.startN) return p;
      p.medianMs = median(win);
      const limit = started ? P.runMs : P.startMs, span = sum;
      started = true; win.length = 0; sum = 0;
      if (p.tier === "low") {
        slowMs = p.medianMs > P.slowMs ? slowMs + span : 0;
        if (slowMs >= P.slowFor && !p.slow) { p.slow = true; onSlow(); }
      } else if (!pinned && p.drops < P.maxDrops && p.medianMs > limit) {
        const prev = p.tier;
        p.tier = lower(prev); p.drops++;
        onDrop(p.tier, prev);
      }
      return p;
    },
    state: () => ({ tier: p.tier, pinned, drops: p.drops, avgMs: +p.avgMs.toFixed(2), medianMs: +p.medianMs.toFixed(2), slow: p.slow }),
  };
  return p;
}

/** ?obs=1 / ?test=1 / ?perf=1 only: window.__perf, plus __logan.perf() and a live tier + avgMs in __logan.state()
 *  (hooks.js reports only the start tier). Getters on __logan are kept. */
export function exposePerf(win, perf) {
  win.__perf = perf;
  const base = win.__logan;
  if (!base) return;
  const d = Object.getOwnPropertyDescriptors(base);
  d.perf = { value: perf.state, enumerable: true };
  d.state = { value: () => ({ ...base.state(), tier: perf.tier, avgMs: perf.avgMs }), enumerable: true };
  Object.defineProperty(win, "__logan", { value: Object.freeze(Object.defineProperties({}, d)), configurable: true });
}
