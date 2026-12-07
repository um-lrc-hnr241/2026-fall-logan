// js/ui/nametags.js (P3-09a): always-on NAME labels over the six teammate hosts, so the player can find them.
// Visible at any distance inside the fog far distance (read from app.three.scene.fog; farther figures are hidden by fog), but only in line of sight: a 2D segment (camera -> host) tested against the building
// footprints (layout.colliders(), rect shapes) a few times a second. WALK only: hidden on the landing, in MAP, READER, TALK, RIDE.
// One DOM card per host, in one layer ("overhead", z 45, app.ui.mount), pointer-events none, aria-hidden.
// P3-09b: the same card carries an approved QUOTE under the name (name, then quote, then a small source line "Build 3" / "Journal").
// Quotes come from data/quotes.json (generated from content/quotes.json by tools/pipeline_quotes.py; approved entries only). A quote shows
// while the host is within QUOTE_SHOW m and in line of sight. The selection stays until farther than QUOTE_HIDE m;
// occlusion, prompts and mode changes only hide its card. A member with several quotes rotates to the next (shuffle-bag, per session)
// only when the player went farther than 14 m and approached within 12 m again. Screen readers: one polite announcement per approach (throttled per host).
// Fonts: Spectral 500 from archive/fonts (self-hosted, OFL), Georgia fallback. Reduced motion: no fade (CSS media query).
// Perf: the per-frame path allocates nothing (preallocated entries and rects, numbers and cached strings only); DOM writes
// happen only when a rounded value changed. Occlusion runs every OCCLUSION_EVERY seconds, not per frame.
//
// Wiring: initNametags(app) -> {update(dt, ctx), onMode(), state(), setQuote(id, text), destroy()}; registers itself with
// app.world.register({update, runIn:["WALK"]}) and app.hooks.register("nametags.state", state) when those exist.

import { loadData } from "../data.js";
import { allSolids } from "../world/solids.js";

export const NAME_Y = 2.65; // m: anchor above the feet (tallest hat tops out near 2.5)
export const FONT_MIN = 13; // px at the far end of the street
export const FONT_MAX = 22; // px up close
export const FONT_REF_DIST = 8; // m: size starts shrinking beyond this
export const OCCLUSION_EVERY = 0.25; // s between line-of-sight tests (4 per second)
export const FADE_SECONDS = 0.18;
export const CAST_RANGE = 40; // m: a cast figure's name shows only inside this range (and in line of sight); hosts show at any distance in town
export const HOST_RANGE = 70; // m: outside the town box a host's name shows only within this distance
export const OPEN_CLASSES = ["card-open", "talk-open", "locations-open", "help-open", "map-open"]; // on <body> or <html>: a card or panel is open, so no world tag draws
export const QUOTE_SHOW = 12; // m: the quote appears at or inside this distance (and in line of sight)
export const QUOTE_HIDE = 14; // m: ... and disappears only beyond this one (hysteresis)
export const ANNOUNCE_GAP = 60; // s: minimum time between two announcements for the same host
export const ANNOUNCE_GAP_ANY = 4; // s: and between any two announcements
export const MAX_TAGS = 6; // most tags on screen at once (desktop)
export const MAX_TAGS_NARROW = 4; // ... when the viewport is narrower than NARROW_PX
export const NARROW_PX = 700;
export const FAR_TAG = 18; // m: cast tags beyond this render smaller and dimmer
const TAIL = 0.6; // m: the test stops this far short of the host, so a host standing against a wall is not hidden by it
const MIN_DEPTH = 0.3;

const FONT_URL = "archive/fonts/spectral-500.woff2";
const CSS = `
@font-face { font-family: "Spectral NT"; src: url("${FONT_URL}") format("woff2"); font-weight: 500; font-style: normal; font-display: swap; }
#nametags { position: fixed; inset: 0; overflow: hidden; pointer-events: none; }
#nametags[hidden] { display: none; }
.nt-card { position: absolute; left: 0; top: 0; box-sizing: border-box; max-width: 22em; padding: .12em .55em .16em; text-align: center; white-space: nowrap;
  font: 500 16px/1.25 "Spectral NT", Georgia, "Times New Roman", serif; letter-spacing: .04em; color: #f3e6c8;
  background: rgba(20,14,10,.78); border: 1px solid rgba(255,192,98,.4); border-radius: 4px; text-shadow: 0 1px 2px #000;
  opacity: 0; will-change: transform; pointer-events: none; transition: opacity ${FADE_SECONDS}s linear; }
.nt-card[data-shown="1"] { opacity: 1; }
.nt-card[data-far="1"] { filter: brightness(.62); }
.nt-card[data-quote="1"] { max-width: none; }
.nt-quote { display: block; box-sizing: border-box; width: 260px; max-width: 70vw; margin: .2em auto 0; padding-top: .25em; border-top: 1px solid rgba(255,192,98,.25);
  font-style: italic; font-size: 15px; line-height: 1.3; letter-spacing: .01em; white-space: normal; }
.nt-quote[hidden], .nt-src[hidden] { display: none; }
.nt-src { display: block; margin-top: .15em; font-size: 11px; font-style: normal; letter-spacing: .12em; text-transform: uppercase; color: #e0c68e; white-space: nowrap; }
.nt-season { margin-left: .4em; padding: 0 .3em; font-size: 10px; letter-spacing: .1em; vertical-align: .25em; color: #1a0f08; background: #e0c68e; border-radius: 3px; }
.nt-season[hidden] { display: none; }
.nt-live { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
@media (prefers-reduced-motion: reduce) { .nt-card { transition: none; } }
`;

// ---- pure helpers (unit-tested in node) -----------------------------------------------------------------------------

/**
 * Camera-space projection of a world point. cam {x,y,z,yaw,pitch,fov (vertical deg),aspect}, view {w,h} (CSS px).
 * Writes {x,y,depth,inView} into `out` (reused, no allocation) and returns it. Camera looks down -z, rotation order YXZ.
 */
export function projectPoint(cam, px, py, pz, view, out) {
  const dx = px - cam.x, dy = py - cam.y, dz = pz - cam.z;
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch || 0), sp = Math.sin(cam.pitch || 0);
  const x1 = cy * dx - sy * dz;
  const z1 = sy * dx + cy * dz;
  const y2 = cp * dy + sp * z1;
  const z2 = -sp * dy + cp * z1;
  const depth = -z2;
  out.depth = depth;
  if (depth < MIN_DEPTH) { out.inView = false; out.x = 0; out.y = 0; return out; }
  const t = Math.tan((cam.fov * Math.PI) / 360);
  const nx = x1 / (depth * t * cam.aspect), ny = y2 / (depth * t);
  out.x = ((nx + 1) / 2) * view.w;
  out.y = ((1 - ny) / 2) * view.h;
  out.inView = Math.abs(nx) <= 1 && Math.abs(ny) <= 1.2;
  return out;
}

/** True when the segment (ax,az)-(bx,bz) touches the oriented rect {cx,cz,rot,hw,hd} (the layout.js rect, local x rotated by rot). */
export function segmentHitsRect(ax, az, bx, bz, r) {
  const c = Math.cos(r.rot), s = Math.sin(r.rot);
  // world -> local: rotate by -rot (local x axis = (cos rot, -sin rot) in (x,z), matching distanceToCollider's convention)
  const lx = (x, z) => (x - r.cx) * c - (z - r.cz) * s;
  const lz = (x, z) => (x - r.cx) * s + (z - r.cz) * c;
  const x0 = lx(ax, az), z0 = lz(ax, az), x1 = lx(bx, bz), z1 = lz(bx, bz);
  return slabHit(x0, z0, x1 - x0, z1 - z0, r.hw, r.hd);
}

function slabHit(x0, z0, ddx, ddz, hw, hd) {
  let t0 = 0, t1 = 1;
  if (Math.abs(ddx) < 1e-9) { if (x0 < -hw || x0 > hw) return false; }
  else {
    let a = (-hw - x0) / ddx, b = (hw - x0) / ddx;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return false;
  }
  if (Math.abs(ddz) < 1e-9) return !(z0 < -hd || z0 > hd);
  let a = (-hd - z0) / ddz, b = (hd - z0) / ddz;
  if (a > b) { const t = a; a = b; b = t; }
  if (a > t0) t0 = a;
  if (b < t1) t1 = b;
  return t0 <= t1;
}

// The Mesa's outer shell: long thin walls (0.4 m) with a glass band, so the 1.4 m rule below would let a name tag draw straight through them
// when seen from outside. A tag inside the lab is never behind these walls from a viewer inside, and the doorway is a gap between south-w/south-e.
const MESA_SHELL = new Set(["solid:mesa-north", "solid:mesa-west", "solid:mesa-east", "solid:mesa-south-w", "solid:mesa-south-e"]);

/** Building footprints that block sight: rect colliders at least 1.4 m both ways with no finite `top` below head height, plus the Mesa's outer walls. */
export function occluderRects(colliders) {
  return colliders.filter((c) => c.kind === "rect" && ((c.hw * 2 >= 1.4 && c.hd * 2 >= 1.4) || MESA_SHELL.has(c.id)) && !(Number.isFinite(c.top) && c.top < NAME_Y));
}

/** Is the straight line from the eye (ex,ez) to a host (hx,hz) blocked by a footprint? Stops TAIL metres short of the host. */
export function occluded(rects, ex, ez, hx, hz) {
  const len = Math.hypot(hx - ex, hz - ez);
  if (len < 1e-6) return false;
  const k = Math.max(0, (len - TAIL) / len);
  const bx = ex + (hx - ex) * k, bz = ez + (hz - ez) * k;
  for (let i = 0; i < rects.length; i++) if (segmentHitsRect(ex, ez, bx, bz, rects[i])) return true;
  return false;
}

/** Label font size in px: FONT_MAX up to FONT_REF_DIST metres, then shrinking with the square root of distance, never below FONT_MIN. */
export function fontPx(dist) {
  if (dist <= FONT_REF_DIST) return FONT_MAX;
  return Math.max(FONT_MIN, Math.min(FONT_MAX, FONT_MAX * Math.sqrt(FONT_REF_DIST / dist)));
}

/** Quote hysteresis: on at <= QUOTE_SHOW, stays on until > QUOTE_HIDE. */
export function quoteNear(dist, wasOn) {
  return wasOn ? dist <= QUOTE_HIDE : dist <= QUOTE_SHOW;
}

/** Card source line: journals read "Journal", Builds keep their label ("Build 3"). */
export function sourceLabel(q) {
  return q && typeof q.file === "string" && q.file.startsWith("journals/") ? "Journal" : String((q && q.source) || "");
}

/** Shuffle-bag step: returns the next index, refilling (shuffled, never starting with `last` when n > 1) when the bag is empty. bag is mutated. */
export function bagNext(bag, n, last, rand) {
  if (n <= 0) return -1;
  if (bag.length === 0) {
    for (let i = 0; i < n; i++) bag.push(i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = bag[i]; bag[i] = bag[j]; bag[j] = t; }
    if (n > 1 && bag[bag.length - 1] === last) { const t = bag[0]; bag[0] = bag[bag.length - 1]; bag[bag.length - 1] = t; } // pop() takes the end
  }
  return bag.pop();
}

// ---- the module -------------------------------------------------------------------------------------------------------

export function initNametags(app, env = {}) {
  const doc = env.doc || (typeof document !== "undefined" ? document : undefined);
  const win = env.win || (typeof window !== "undefined" ? window : undefined);
  const hosts = app.layout.places().filter((p) => p.kind === "host");
  // town buildings plus the open-world solids (Mesa walls, ranch, cabins ...): one list, built once, same register the collision uses
  const solids = env.solids || (app.solids && typeof app.solids.all === "function" ? app.solids.all() : allSolids());
  const rects = occluderRects(app.layout.colliders().concat(solids));
  const tb = app.layout.town || app.layout.bounds || null; // town box {x:[min,max], z:[min,max]}
  const openNode = (n) => { // no allocation
    if (!n || !n.classList) return false;
    for (let i = 0; i < OPEN_CLASSES.length; i++) if (n.classList.contains(OPEN_CLASSES[i])) return true;
    return false;
  };
  const view = { w: (win && win.innerWidth) || 1280, h: (win && win.innerHeight) || 800 };
  const cam = { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, fov: 70, aspect: view.w / view.h };
  const proj = { x: 0, y: 0, depth: 0, inView: false };
  let walking = false;
  let clock = 0; // s of update() time, for the announcement throttle
  let lastAnyAnnounce = -1e9;
  const rand = env.rand || Math.random;
  let live = null;
  let acc = OCCLUSION_EVERY; // test on the first frame
  let root = null;
  const placed = []; // declutter: rects of already placed labels this frame, reused
  const mkEntry = (id, name, x, z) => ({
    id, name, x, z, gy: 0, fig: null, cast: false, season: "", el: null, quoteEl: null,
    occluded: false, onScreen: false, shown: false, quotes: [], bag: [], last: -1, qOn: false, quote: null, lastAnnounce: -1e9, pending: false, qLines: 0, qDisp: false, wN: 0, hN: 0, wQ: 0, hQ: 0, px: 0, sx: 0, sy: 0, fs: 0, dist: 0, w: 0, hgt: 0, order: 0,
  });
  const entries = hosts.map((h) => mkEntry(h.id, h.label, h.x, h.z));
  for (let i = 0; i < entries.length; i++) placed.push({ x0: 0, y0: 0, x1: 0, y1: 0 });
  const byDist = entries.slice();
  const crowdOf = () => (app.world && app.world.crowd) || null;
  let castRev = -1;

  /** Card text: "Name · S1E4" when the cast figure has an episode tag (folk carry it inside their name already). */
  const castLabel = (f) => { const n = f.name || f.id; return f.ep ? n + " \u00b7 " + f.ep : n; };

  function mkCard(e) {
    if (!doc || !root) return;
    const el = doc.createElement("div");
    el.className = "nt-card";
    el.dataset.id = e.id;
    el.dataset.shown = "0";
    const nm = doc.createElement("span");
    nm.className = "nt-name";
    nm.textContent = e.name;
    const q = doc.createElement("span");
    q.className = "nt-quote";
    q.hidden = true;
    const src = doc.createElement("span");
    src.className = "nt-src";
    src.hidden = true;
    el.append(nm);
    if (e.season === "S2") { // small season tag after the name
      const tag = doc.createElement("span");
      tag.className = "nt-season";
      tag.textContent = "S2";
      el.append(tag);
    }
    el.append(q, src);
    root.appendChild(el);
    e.el = el;
    e.quoteEl = q;
    e.srcEl = src;
  }
  /** The cast (named figures of the crowd) joins the cards once, and again whenever figures are added. Allocates only then. */
  function syncCast() {
    const crowd = crowdOf();
    if (!crowd || typeof crowd.namedFigures !== "function" || crowd.namedRev === castRev) return;
    castRev = crowd.namedRev;
    const have = new Set(entries.map((e) => e.id));
    const tagged = typeof crowd.taggedFolk === "function" ? crowd.taggedFolk() : [];
    for (const f of crowd.namedFigures().concat(tagged)) {
      if (have.has(f.id)) continue;
      const e = mkEntry(f.id, castLabel(f), f.x, f.z);
      e.cast = true; e.fig = f; e.season = f.season || "S1";
      entries.push(e); byDist.push(e); placed.push({ x0: 0, y0: 0, x1: 0, y1: 0 });
      mkCard(e);
    }
  }

  if (doc) {
    if (!doc.getElementById("nametags-style")) {
      const st = doc.createElement("style");
      st.id = "nametags-style";
      st.textContent = CSS;
      doc.head.appendChild(st);
    }
    root = doc.createElement("div");
    root.id = "nametags";
    root.setAttribute("aria-hidden", "true");
    root.hidden = true;
    for (const e of entries) mkCard(e);
    live = doc.createElement("div"); // outside the aria-hidden layer: the one polite announcement per approach
    live.id = "nametags-live";
    live.className = "nt-live";
    live.setAttribute("role", "status");
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-atomic", "true");
    doc.body.appendChild(live);
    if (app.ui && typeof app.ui.mount === "function") app.ui.mount("overhead", root);
    else doc.body.appendChild(root);
    if (win && typeof win.addEventListener === "function") {
      win.addEventListener("resize", () => { view.w = win.innerWidth || view.w; view.h = win.innerHeight || view.h; cam.aspect = view.w / view.h; });
    }
  }

  const walkOk = (mode) => mode === "WALK";
  function setWalking(mode) {
    const on = walkOk(mode);
    if (on === walking) return;
    walking = on;
    if (root) root.hidden = !on;
    if (on) acc = OCCLUSION_EVERY; // fresh line-of-sight test on re-entry
    else for (const e of entries) hide(e);
  }
  function hide(e) {
    showQuote(e, false);
    if (!e.shown) return;
    e.shown = false;
    if (e.el) e.el.dataset.shown = "0";
  }

  function update(dt, ctx) {
    const mode = ctx && ctx.mode ? ctx.mode : app.mode && app.mode.current;
    setWalking(mode);
    if (!walking) return;
    syncCast();
    clock += dt || 0;
    const pose = (ctx && ctx.pose) || (app.controls && app.controls.pose && app.controls.pose());
    if (!pose) return;
    const c3 = app.three && app.three.camera;
    cam.x = pose.x; cam.z = pose.z; cam.yaw = pose.yaw || 0; cam.pitch = pose.pitch || 0;
    cam.y = app.controls && typeof app.controls.cameraY === "function" ? app.controls.cameraY() : 1.6;
    if (c3) { cam.fov = c3.fov || 70; cam.aspect = c3.aspect || cam.aspect; }
    const fog = app.three && app.three.scene && app.three.scene.fog;
    const sight = fog && Number.isFinite(fog.far) ? fog.far : Infinity; // a figure beyond the fog far distance (tier-dependent) is not in sight
    acc += dt || 0;
    const retest = acc >= OCCLUSION_EVERY;
    if (retest) acc = 0;
    if ((doc && (openNode(doc.body) || openNode(doc.documentElement))) || (app.ui && app.ui.blocking)) { // a card or panel is open: world tags stay out of its way
      for (let i = 0; i < entries.length; i++) hide(entries[i]);
      acc = OCCLUSION_EVERY; // the first frame after close re-tests line of sight
      return;
    }
    const inTown = !tb || (pose.x >= tb.x[0] && pose.x <= tb.x[1] && pose.z >= tb.z[0] && pose.z <= tb.z[1]);
    const promptId = app.interact && typeof app.interact.state === "function" ? app.interact.state().prompt : null;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.fig) { e.x = e.fig.x; e.z = e.fig.z; e.gy = e.fig.y; }
      if (e.fig && e.fig.kind === "folk" && (e.fig.hidden || !e.fig.tiers.includes(crowdOf().tier))) { e.occluded = true; e.onScreen = false; e.want = false; continue; } // a show folk absent at this tier // a cast figure walks and may stand on high ground
      e.dist = Math.hypot(e.x - cam.x, e.z - cam.z);
      if ((e.cast ? e.dist > CAST_RANGE : !inTown && e.dist > HOST_RANGE) || (e.fig && e.dist > CAST_RANGE)) { e.occluded = true; e.onScreen = false; e.want = false; if (e.qOn) setQuoteOn(e, false); continue; } // out of range: no test, no projection; a quote that was on goes off, so the next approach picks and announces afresh
      if (retest) e.occluded = occluded(rects, cam.x, cam.z, e.x, e.z);
      projectPoint(cam, e.x, NAME_Y + e.gy, e.z, view, proj);
      e.onScreen = proj.inView;
      e.sx = proj.x; e.sy = proj.y;
      e.far = e.cast && e.dist > FAR_TAG;
      e.fs = Math.round((e.far ? Math.max(11, fontPx(e.dist) * 0.85) : fontPx(e.dist)) * 2) / 2;
      const visible = e.dist <= sight && !e.occluded && e.id !== promptId;
      const near = e.quotes.length > 0 && quoteNear(e.dist, e.qOn) && (e.qOn || visible);
      if (near !== e.qOn) setQuoteOn(e, near);
      else if (e.pending && e.qOn && visible) announce(e, sourceLabel(e.quote));
      e.want = e.onScreen && e.dist <= sight && !e.occluded && e.id !== promptId; // the prompted host already shows its name in the prompt card
    }
    // nearest first; a farther label that would overlap a nearer one is nudged up (declutter)
    byDist.sort(byDistance);
    let n = 0;
    const cap = view.w < NARROW_PX ? MAX_TAGS_NARROW : MAX_TAGS;
    for (let i = 0; i < byDist.length; i++) {
      const e = byDist[i];
      if (!e.want || n >= cap) { hide(e); continue; }
      if (e.w === 0 || e.fs !== e.px) { // measure only when the font size changed
        if (e.el && e.el.style) e.el.style.fontSize = e.fs + "px";
        e.px = e.fs;
        measure(e);
      }
      const x0 = Math.round(e.sx);
      const sy = Math.round(e.sy);
      // a quoted card takes priority by distance: it keeps its quote only if the whole card fits without touching a nearer card;
      // otherwise this card shows its name only (the quote state is kept, so nothing rotates). Name-only cards stack upward.
      let q = e.qOn;
      if (q) {
        const qy = Math.max(sy, e.hQ + 6); // keep a tall card on screen when the head is near the top edge
        for (let k = 0; k < n && q; k++) if (overlaps(placed[k], x0 - e.wQ / 2, qy - e.hQ, x0 + e.wQ / 2, qy)) q = false;
      }
      showQuote(e, q);
      const w = q ? e.wQ : e.wN, hgt = q ? e.hQ : e.hN;
      const half = w / 2, x = w >= view.w ? view.w / 2 : Math.min(Math.max(x0, half), view.w - half); // keep the whole card inside the viewport
      let y = q ? Math.max(sy, hgt + 6) : sy;
      if (e.cast) { // a cast tag that would touch a nearer tag is dropped, not nudged
        let hit = false;
        for (let k = 0; k < n && !hit; k++) if (overlaps(placed[k], x - w / 2, y - hgt, x + w / 2, y)) hit = true;
        if (hit) { hide(e); continue; }
      }
      for (let pass = 0; pass < n && !q; pass++) {
        let moved = false;
        for (let k = 0; k < n; k++) if (overlaps(placed[k], x - w / 2, y - hgt, x + w / 2, y)) { y = placed[k].y0 - 2; moved = true; }
        if (!moved) break; // stacked above the nearer labels
      }
      const r = placed[n++];
      r.x0 = x - w / 2; r.x1 = x + w / 2; r.y0 = y - hgt; r.y1 = y;
      if (e.el && e.el.style && (x !== e.tx || y !== e.ty)) {
        e.tx = x; e.ty = y;
        e.el.style.transform = "translate(" + x + "px," + y + "px) translate(-50%,-100%)";
      }
      const farV = e.far ? "1" : "0";
      if (e.el && e.el.dataset && e.el.dataset.far !== farV) e.el.dataset.far = farV;
      if (!e.shown) { e.shown = true; if (e.el) e.el.dataset.shown = "1"; }
    }
  }
  const byDistance = (a, b) => (a.cast === b.cast ? a.dist - b.dist : a.cast ? 1 : -1); // hosts (with their quotes) are placed first, cast cards are nudged around them

  const overlaps = (r, x0, y0, x1, y1) => x0 < r.x1 + 2 && x1 > r.x0 - 2 && y0 < r.y1 + 2 && y1 > r.y0 - 2;

  function measure(e) { // estimate sizes (no layout read): close enough for overlap
    e.wN = Math.round((e.name.length + (e.season === "S2" ? 3 : 0)) * e.px * 0.55 + e.px);
    e.hN = Math.round(e.px * 1.6);
    e.wQ = Math.max(e.wN, 290);
    e.hQ = e.hN + e.qLines * 20 + 40;
    e.w = e.wN;
  }

  /** Show or hide the quote lines of a card (display only; the quote state e.qOn is what rotates). */
  function showQuote(e, vis) {
    if (e.qDisp === vis) return;
    e.qDisp = vis;
    if (e.quoteEl) e.quoteEl.hidden = !vis;
    if (e.srcEl) e.srcEl.hidden = !vis || !e.srcEl.textContent;
    if (e.el) e.el.dataset.quote = vis ? "1" : "0";
    e.tx = NaN;
  }

  /** The quote line turns on (next quote from the bag) or off. Runs only on a change, so the per-frame path stays allocation-free. */
  function setQuoteOn(e, on) {
    e.qOn = on;
    if (on) {
      const i = bagNext(e.bag, e.quotes.length, e.last, rand);
      e.last = i;
      const q = e.quotes[i];
      e.quote = q;
      const label = sourceLabel(q);
      e.qLines = Math.max(1, Math.ceil((q.text.length + 2) / 31)); // ~31 characters per line at 260 px, 15 px italic
      if (e.quoteEl) e.quoteEl.textContent = "\u201c" + q.text + "\u201d";
      if (e.srcEl) e.srcEl.textContent = label;
      e.qDisp = null; // the draw loop decides whether it fits
      announce(e, label);
    } else {
      e.quote = null;
      e.pending = false;
      if (e.quoteEl) e.quoteEl.textContent = "";
      if (e.srcEl) e.srcEl.textContent = "";
      e.qDisp = null;
      showQuote(e, false);
    }
    e.w = 0; e.tx = NaN;
  }

  function announce(e, label) {
    if (!live || clock - e.lastAnnounce < ANNOUNCE_GAP) { e.pending = false; return; }
    if (clock - lastAnyAnnounce < ANNOUNCE_GAP_ANY) { e.pending = true; return; } // another host was just announced: say this one a moment later
    e.pending = false;
    e.lastAnnounce = lastAnyAnnounce = clock;
    live.textContent = e.name + ". Quote: " + e.quote.text + (label ? ", from " + label : "") + ".";
  }

  /** data/quotes.json shape: {stem: [{text, source, href, file}]}. Keeps only entries with text; stem = host id without "host-". */
  function setQuotes(data) {
    for (const e of entries) {
      if (e.cast) continue; // quotes belong to the hosts
      const list = data && data[e.id.replace(/^host-/, "")];
      e.quotes = Array.isArray(list) ? list.filter((q) => q && typeof q.text === "string" && q.text) : [];
      e.bag.length = 0; e.last = -1;
      if (e.qOn) setQuoteOn(e, false);
    }
  }
  if (env.quotes) setQuotes(env.quotes);
  else if (env.quotes === undefined && doc) loadData("quotes", null, env).then(setQuotes).catch(() => {});

  const api = {
    el: root,
    update,
    onMode(next) { setWalking(next); },
    /** For tests and later quote wiring. */
    state: () => ({
      walking,
      labels: entries.map((e) => ({ id: e.id, name: e.name, season: e.season, cast: e.cast, quote: e.quote ? e.quote.text : null, quoteOn: e.qOn, quoteShown: !!(e.qOn && e.qDisp && e.shown), shown: e.shown, occluded: e.occluded, onScreen: e.onScreen, x: e.sx, y: e.sy, rx: e.tx, ry: e.ty, rw: e.qDisp ? e.wQ : e.wN, rh: e.qDisp ? e.hQ : e.hN, far: !!e.far, fontPx: e.fs, dist: e.dist })),
    }),
    /** Measures n calls of update() on the current pose: {ms: total, perCall: ms}. For the perf check (t42), not used by the game. */
    bench(n = 600) {
      const t0 = performance.now();
      for (let i = 0; i < n; i++) update(1 / 60, { mode: "WALK" });
      const ms = performance.now() - t0;
      return { ms, perCall: ms / n };
    },
    /** Feed approved quotes ({stem: [{text, source, href, file}]}); used by the loader and by tests. */
    setQuotes,
    destroy() { if (app.ui && app.ui.unmount) app.ui.unmount("overhead"); else if (root && root.parentNode) root.parentNode.removeChild(root); unreg(); if (live && live.parentNode) live.parentNode.removeChild(live); },
  };
  let unreg = () => {};
  if (app.hooks && typeof app.hooks.register === "function") { app.hooks.register("nametags.state", api.state); app.hooks.register("nametags.bench", api.bench); }
  if (app.bus && typeof app.bus.on === "function") app.bus.on("mode:enter", (e) => setWalking(e && e.mode));
  if (app.world && typeof app.world.register === "function") unreg = app.world.register({ update, runIn: ["WALK"] });
  setWalking(app.mode && app.mode.current);
  return api;
}
