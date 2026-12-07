// js/map/region.js (P3-19): the region map and fast travel. Inside the town map (MAP mode) a second M or the "Region" button
// opens a second plate: the whole land from above, painted once into one backdrop canvas (no chunks, no 3D draw), with a pin for
// every place and train halt, the train line, and a "you are here" marker. Pins are DOM buttons placed in percent of the square plate,
// so nothing is computed per frame. Found pins travel: fade out, place the player at the approach point facing the place, fade in, WALK.
// Unfound pins show "?" and do nothing. Esc leaves back to WALK where you were. Pure logic (no DOM, no three) up to initRegion(app).
import { ORIGIN, LIMITS, RIVER, ROAD, RANCH_ROAD, BUTTES } from "../world/biome-data.js";
import { walkable as groundWalkable } from "../world/height.js";
import { distanceToCollider } from "../world/layout.js";
import { solidsClear, peoplePins, personApproach, clusterIndex, layoutRegionPins, NARROW_PLATE, personIconSvg, STR as PSTR } from "./people.js";

export const PLATE = Object.freeze({ cx: ORIGIN[0], cz: ORIGIN[1], half: 1000 }); // metres: the square shown
/** Pure. A copy of `list` sorted alphabetically by displayed name (case-insensitive localeCompare); `nameOf` picks the text shown. */
export function sortByName(list, nameOf = (x) => x.name) {
  const n = (x) => String(nameOf(x) ?? "");
  return [...list].sort((a, b) => n(a).localeCompare(n(b), undefined, { sensitivity: "base" }));
}
export const FADE_SECONDS = 0.35; // each way
export const STOOD_KEY = "halt:"; // found-store id for "stood on this platform": halt:<stop id>
export const SWEETWATER = "sweetwater";
export const STR = Object.freeze({ heading: "The Region", unknown: "?", button: "Region", back: "Back to the town map", here: "You are here", hint: "Click a place you have found to travel there. M returns to the town map, Esc leaves.", locked: "Not found yet" });

/** World metres -> position on the plate, 0..1 (u east, v south; north is up). */
export const toPlate = (x, z, p = PLATE, out = { u: 0, v: 0 }) => { out.u = (x - p.cx) / (2 * p.half) + 0.5; out.v = (z - p.cz) / (2 * p.half) + 0.5; return out; };

/** yaw that makes the walker's forward (-sin yaw, -cos yaw) point from (ax, az) at (tx, tz). */
export const yawToward = (ax, az, tx, tz) => Math.atan2(-(tx - ax), -(tz - az));

/** Arrival pose for a landmark: 80% of its radius from it on the town side, on walkable ground, facing it. */
export const LANDMARK_CLEAR = 2; // m the visitor stands from every solid (a wall closer than this fills the view when they turn round)
export function landmarkApproach(it, walkable = groundWalkable) {
  const d = Math.max(2.5, it.radius * 0.8);
  const base = Math.atan2(ORIGIN[1] - it.z, ORIGIN[0] - it.x);
  for (const margin of [LANDMARK_CLEAR, 0]) { // open ground first; the old walkable-only rule is the fallback
    for (let k = 0; k < 24; k++) {
      const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12); // 0, +15, -15, +30 ... degrees
      for (const dd of [d, d * 0.5, d * 0.25]) {
        const x = it.x + Math.cos(a) * dd, z = it.z + Math.sin(a) * dd;
        if (walkable(x, z, LIMITS.player) && (margin === 0 || solidsClear(x, z, margin))) return { x, z, yaw: yawToward(x, z, it.x, it.z), pitch: 0 };
      }
    }
  }
  return { x: it.x, z: it.z, yaw: 0, pitch: 0 };
}

/** The platform the player stands on at a halt. Sweetwater: data platform box, facing the station door (not the rails). Others: layoutHalts' stand spot. */
export function haltStand(stop, haltLayout = null) {
  const hl = haltLayout && haltLayout.find((h) => h.id === stop.id);
  if (hl) return { x: hl.stand.x, z: hl.stand.z, yaw: hl.stand.yaw, pitch: 0 };
  if (stop.platform) { // data box beside the line at x: stand on the track side, a few metres up the platform, facing the station's platform door (west, toward the town)
    const x = stop.platform.x[1] - 1.2, z = stop.z + 4.5;
    return { x, z, yaw: yawToward(x, z, stop.platform.x[0], stop.z), pitch: 0 };
  }
  return { x: stop.x, z: stop.z, yaw: 0, pitch: 0 };
}

/** True when (x, z) is on the halt's 14 x 3 m platform (plus pad) given its layout entry {plat:{cx,cz,rot}}. */
export function onPlatform(hl, x, z, pad = 1) {
  const dx = x - hl.plat.cx, dz = z - hl.plat.cz, s = Math.sin(hl.plat.rot), c = Math.cos(hl.plat.rot);
  return Math.abs(dx * s + dz * c) <= 7 + pad && Math.abs(dx * c - dz * s) <= 1.5 + pad;
}

/**
 * The pins: one per landmark item and one per train stop. found(id) says whether an id is in the found store; stood(id) whether the
 * player has stood on that halt's platform. A halt is found when stood, or when a place with the same id is found, or it is Sweetwater.
 * Ids are "place:<id>" and "halt:<id>" so the two kinds never clash (Escalante is both).
 */
export function buildPins({ items = [], stops = [], found = () => false, stood = () => false, haltLayout = null, walkable = groundWalkable } = {}) {
  const pins = [];
  for (const it of items) {
    pins.push({ id: "place:" + it.id, kind: "place", ref: it.id, label: it.label, x: it.x, z: it.z, found: !!found(it.id), arrive: landmarkApproach(it, walkable) });
  }
  for (const s of stops) {
    const isFound = s.id === SWEETWATER || !!stood(s.id) || !!found(s.id);
    pins.push({ id: "halt:" + s.id, kind: "halt", ref: s.id, label: s.label, x: s.x, z: s.z, found: isFound, arrive: haltStand(s, haltLayout) });
  }
  return pins;
}

/** Display text of a pin: the name when found, "?" when not. */
export const pinText = (p) => (p.found ? p.label.replace(/^the /, "").replace(/^./, (c) => c.toUpperCase()) : STR.unknown);

// ---- the backdrop: one canvas, painted once ----
export function paintBackdrop(g, size, trainData, p = PLATE) {
  const k = size / (2 * p.half), X = (x) => (x - p.cx) * k + size / 2, Z = (z) => (z - p.cz) * k + size / 2;
  g.fillStyle = "#c9a97a"; g.fillRect(0, 0, size, size);
  const rg = g.createRadialGradient(X(ORIGIN[0]), Z(ORIGIN[1]), 0, X(ORIGIN[0]), Z(ORIGIN[1]), 1100 * k);
  rg.addColorStop(0, "#e2c993"); rg.addColorStop(0.55, "#d3b27c"); rg.addColorStop(LIMITS.player / 1100, "#b98f5c"); rg.addColorStop(1, "#7d5a3a");
  g.fillStyle = rg; g.fillRect(0, 0, size, size);
  g.strokeStyle = "#8a6a44"; g.lineWidth = 2; g.setLineDash([6, 6]);
  g.beginPath(); g.arc(X(ORIGIN[0]), Z(ORIGIN[1]), LIMITS.player * k, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  const line = (pts, color, w) => { g.strokeStyle = color; g.lineWidth = w; g.lineJoin = "round"; g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(X(q[0]), Z(q[1])) : g.moveTo(X(q[0]), Z(q[1])))); g.stroke(); };
  line(RIVER.pts, "#6f9bb0", 7); line(ROAD.pts, "#f0dfb8", 3); line(RANCH_ROAD.pts, "#f0dfb8", 2);
  for (const b of BUTTES) { g.fillStyle = "#9a6a48"; g.beginPath(); g.arc(X(b.x), Z(b.z), Math.max(3, b.r * k * 1.1), 0, Math.PI * 2); g.fill(); g.strokeStyle = "#6c4630"; g.lineWidth = 1.5; g.stroke(); }
  g.fillStyle = "#7a4a2a"; g.fillRect(X(ORIGIN[0]) - 75 * k, Z(ORIGIN[1]) - 75 * k, 150 * k, 150 * k); // the town box (150 m ring ~ 150 m square)
  if (trainData && trainData.legs) for (const l of trainData.legs) { line(l.pts, "#2a1e16", 4); g.setLineDash([2, 7]); line(l.pts, "#f3e6cc", 2); g.setLineDash([]); }
}

const css = (e, s) => { e.style.cssText = s; return e; };

/** Slide pins that cross the screen edge back inside (margin only). Every pin's margin is reset first, so a phone-width margin never survives a wider layout (active=false just resets). */
export function clampPinList(els, W, active) {
  const list = Array.from(els);
  for (const b of list) b.style.marginLeft = "";
  if (!active) return;
  for (const b of list) {
    if (b.style.display === "none") continue;
    const r = b.getBoundingClientRect(); if (!r.width) continue;
    const over = r.right > W - 4 ? W - 4 - r.right : r.left < 4 ? 4 - r.left : 0;
    if (over) b.style.marginLeft = over.toFixed(1) + "px";
  }
}
export function initRegion(app, env = {}) {
  const win = env.win || window, doc = env.doc || document;
  const reduced = () => !!(win.LOGAN_CAPS && win.LOGAN_CAPS.reducedMotion) || !!(win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const modeNow = () => (app.mode ? app.mode.current : "LANDING");
  const bus = (n, p) => { if (app.bus) app.bus.emit(n, p); };
  let trainData = env.trainData || null;
  let pins = [], pinEls = new Map(), isOpen = false, removeEsc = null, built = false, hereEl = null, btn = null, panelTried = false;
  let travel = null; // {phase:'out'|'in', t, pin}
  let lay = null, clusterEls = new Map(), popup = null, layW = -1; // narrow-plate clustering (computed on open / resize, never per frame)
  let lastTravel = null, stoodT = 0;
  const stoodNow = new Set();

  const found = (id) => !!(app.landmarks && app.landmarks.foundIds().includes(id)) || (app.store && app.store.found ? app.store.found().includes(id) : false);
  const stood = (id) => stoodNow.has(id) || (app.store && app.store.found ? app.store.found().includes(STOOD_KEY + id) : false);
  const haltLayout = () => (app.train && app.train.halts && app.train.halts.halts) || null;
  // ---- cast27: people pins (every named figure, never gated), a People toggle, and the same list in the town map panel ----
  let peopleOn = true, wallsCache = null, listRev = -1, peopleBox = null, peopleList = null, peopleBtn = null, regionPeopleBtn = null;
  const crowd = () => (app.world && app.world.crowd) || null;
  const figs = () => (crowd() && crowd().namedFigures ? crowd().namedFigures() : []);
  const clear = (x, z) => { // town walls only (terrain and open-world solids are checked by personApproach): 0.5 m clear of every wall, post and clutter
    if (!app.layout || !app.layout.crowdObstacles) return true;
    if (!wallsCache) wallsCache = app.layout.crowdObstacles().filter((c) => c.top === undefined || c.top === Infinity);
    for (let i = 0; i < wallsCache.length; i++) if (distanceToCollider(wallsCache[i], x, z) < 0.5) return false;
    return true;
  };
  const compute = () => buildPins({ items: (app.landmarks && app.landmarks.items) || [], stops: (trainData && trainData.stops) || [], found, stood, haltLayout: haltLayout() }).concat(peoplePins(figs(), { clear }));

  // ---- DOM ----
  const root = css(doc.createElement("div"), "position:fixed;inset:0;z-index:53;display:none;align-items:center;justify-content:center;background:#2b1d12;font-family:Georgia,'Times New Roman',serif;color:#3a2216");
  const mst = doc.createElement("style");
  mst.textContent = "@media (max-width: 700px), (max-height: 520px) { #region-head button { min-height: 40px; } #region [data-pin]::after { content: ''; position: absolute; inset: -10px -4px; } #region [data-cluster]::after { content: ''; position: absolute; inset: -10px 0; } #region-head { flex-wrap: wrap; right: 1rem; top: 3.6rem !important; } #region-head h2 { flex: 1 0 100%; } #region-hint { right: 7.5rem; } } @media (max-height: 520px) and (min-width: 701px) { #region-head { flex-direction: column; align-items: flex-start; width: calc(50vw - 43vh - 1.5rem); right: auto; top: 3.6rem !important; } #region-hint { max-width: calc(50vw - 43vh - 1.5rem); } }";
  doc.head.appendChild(mst);
  root.id = "region"; root.hidden = true; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", STR.heading);
  const head = css(doc.createElement("div"), "position:absolute;left:1rem;top:1rem;display:flex;gap:.8rem;align-items:center");
  const h2 = css(doc.createElement("h2"), "margin:0;font-size:.9rem;letter-spacing:.22em;text-transform:uppercase;color:#f3e6cc"); h2.textContent = STR.heading; h2.id = "region-heading"; h2.tabIndex = -1;
  const back = css(doc.createElement("button"), "font:inherit;cursor:pointer;padding:.3rem .7rem;background:#f3e6cc;color:#3a2216;border:1px solid #7a1f1a;border-radius:4px"); back.type = "button"; back.textContent = STR.back; back.id = "region-back";
  regionPeopleBtn = css(doc.createElement("button"), "font:inherit;cursor:pointer;padding:.3rem .7rem;background:#f3e6cc;color:#3a2216;border:1px solid #2f5a44;border-radius:4px");
  regionPeopleBtn.type = "button"; regionPeopleBtn.id = "region-people"; regionPeopleBtn.setAttribute("aria-pressed", "true"); regionPeopleBtn.textContent = PSTR.on;
  regionPeopleBtn.addEventListener("click", () => api.setPeople(!peopleOn));
  head.id = "region-head"; head.append(h2, back, regionPeopleBtn);
  const hint = css(doc.createElement("p"), "position:absolute;left:1rem;bottom:1rem;margin:0;color:#f3e6cc;font-size:.85rem;max-width:30rem"); hint.textContent = STR.hint; hint.id = "region-hint";
  const plate = css(doc.createElement("div"), "position:relative;height:min(86vh,86vw);aspect-ratio:1;border:3px solid #7a1f1a;box-shadow:0 8px 30px #0008;background:#c9a97a");
  plate.id = "region-plate";
  const cv = css(doc.createElement("canvas"), "position:absolute;inset:0;width:100%;height:100%");
  cv.width = cv.height = 1024; cv.id = "region-backdrop";
  plate.appendChild(cv);
  root.append(plate, head, hint);
  doc.body.appendChild(root);
  const fade = css(doc.createElement("div"), "position:fixed;inset:0;background:#05070f;opacity:0;pointer-events:none;z-index:56"); fade.id = "region-fade"; fade.setAttribute("aria-hidden", "true");
  doc.body.appendChild(fade);

  function build() {
    if (built || !trainData) return;
    built = true;
    paintBackdrop(cv.getContext("2d"), 1024, trainData);
  }
  function placePins() {
    pins = compute();
    const seen = new Set();
    const fan = clusterIndex(pins.filter((q) => q.kind === "person"));
    for (const p of pins) {
      seen.add(p.id);
      let b = pinEls.get(p.id);
      if (p.kind === "person") { placePerson(p, b, fan.get(p.id)); continue; }
      if (b) b.style.transform = "translate(-50%,-100%)";
      if (!b) {
        b = css(doc.createElement("button"), "position:absolute;transform:translate(-50%,-100%);font:inherit;font-size:.78rem;cursor:pointer;white-space:nowrap;padding:.12rem .45rem;border-radius:10px;border:1.5px solid #7a1f1a;z-index:2");
        b.type = "button"; b.dataset.pin = p.id; b.dataset.kind = p.kind;
        const u = toPlate(p.x, p.z);
        b.style.left = (u.u * 100).toFixed(3) + "%"; b.style.top = (u.v * 100).toFixed(3) + "%";
        b.addEventListener("click", () => travelTo(p.id));
        plate.appendChild(b); pinEls.set(p.id, b);
      }
      b.dataset.found = p.found ? "1" : "0";
      b.textContent = pinText(p);
      b.setAttribute("aria-label", p.found ? `Travel to ${p.label}` : `${STR.locked}: ${p.kind === "halt" ? "train halt" : "place"}`);
      b.setAttribute("aria-disabled", p.found ? "false" : "true");
      b.style.background = p.found ? (p.kind === "halt" ? "#2a1e16" : "#f3e6cc") : "#d9c7a4";
      b.style.color = p.found ? (p.kind === "halt" ? "#ffc062" : "#3a2216") : "#5b4630";
      b.style.cursor = p.found ? "pointer" : "default";
    }
    layW = -1; relayout();
    if (!hereEl) { hereEl = css(doc.createElement("div"), "position:absolute;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#d23a2a;border:3px solid #fff;pointer-events:none;box-shadow:0 0 0 3px #d23a2a88"); hereEl.id = "region-here"; hereEl.title = STR.here; plate.appendChild(hereEl); }
  }
  /** Narrow plate (< NARROW_PLATE px drawn): person pins become count badges, place pins are nudged clear. Wide plate: the fan-out, untouched. */
  function relayout() {
    const w = plate.getBoundingClientRect ? plate.getBoundingClientRect().width : 0;
    if (w === layW) return; layW = w;
    closePopup();
    for (const e of clusterEls.values()) e.remove();
    clusterEls.clear(); lay = null;
    const placePins_ = pins.filter((q) => q.kind !== "person"), people = pins.filter((q) => q.kind === "person");
    const narrow = w > 0 && w < NARROW_PLATE;
    for (const [id, b] of pinEls) { // reset to the wide look first
      const nm = b.querySelector(".person-name"); if (nm) nm.style.display = "";
      b.style.margin = ""; b.dataset.clustered = "0";
      if (id.startsWith("person:")) { b.hidden = !peopleOn; b.style.display = peopleOn ? "" : "none"; }
    }
    if (!narrow) { const fan = clusterIndex(people); for (const p of people) { const b = pinEls.get(p.id); if (b) placePerson(p, b, fan.get(p.id)); } for (const b of pinEls.values()) if (b.dataset.kind !== "person") b.style.transform = "translate(-50%,-100%)"; return; }
    const hubOf = (id, name) => { const h = pins.find((q) => q.id === id); return h ? { x: h.x, z: h.z, name: typeof name === "function" ? name(h) : name } : null; };
    lay = layoutRegionPins({ places: placePins_, people, plateW: w, pinText, hubs: [hubOf("place:mesa", (h) => String(h.label).replace(/^the\s+/i, "") + " staff"), hubOf("halt:sweetwater", "Sweetwater")].filter(Boolean), proj: (p) => { const u = toPlate(p.x, p.z); return { x: u.u * w, y: u.v * w }; } });
    for (const it of lay.items) {
      const pos = `translate(calc(-50% + ${it.dx}px), calc(-100% + ${it.dy}px))`, left = (it.x / w * 100).toFixed(3) + "%", top = (it.y / w * 100).toFixed(3) + "%";
      if (it.type === "place") { const b = pinEls.get(it.id); if (b) { b.style.transform = pos; } continue; }
      const memberEls = it.members.map((m) => pinEls.get(m.id)).filter(Boolean);
      for (const b of memberEls) { b.style.display = "none"; b.dataset.clustered = "1"; }
      const c = css(doc.createElement("button"), "position:absolute;font:inherit;font-size:.72rem;cursor:pointer;white-space:nowrap;padding:.08rem .4rem;border-radius:10px;border:1.5px solid #2f5a44;background:#e4eadc;color:#1f3a2c;z-index:3;left:" + left + ";top:" + top + ";transform:" + pos);
      c.type = "button"; c.dataset.cluster = it.id; c.dataset.count = String(it.members.length);
      if (it.type === "cluster") c.textContent = it.label; else c.innerHTML = personIconSvg;
      c.setAttribute("aria-label", it.type === "cluster" ? `${it.label}: ${it.members.map((m) => m.label).join(", ")}` : `${PSTR.travel} ${it.label}`);
      c.title = it.members.map((m) => m.label).join(", ");
      c.hidden = !peopleOn; c.style.display = peopleOn ? "" : "none";
      c.addEventListener("click", (ev) => { ev.stopPropagation(); openPopup(it, c); });
      plate.appendChild(c); clusterEls.set(it.id, c);
    }
  }
  function closePopup() { if (popup) { popup.remove(); popup = null; } root.style.alignItems = "center"; plate.style.marginTop = ""; if (hint.dataset.sheetHid) { hint.style.display = ""; delete hint.dataset.sheetHid; } }
  /** A small list inside the map plate: one button per person, tap to travel. */
  function openPopup(it, anchor) {
    const same = popup && popup.dataset.for === it.id; closePopup(); if (same) return;
    const sheet = !!lay; // narrow plate: a bottom sheet under the plate (never over its pins); wide plate: the in-plate list as before
    if (sheet) {
      const hb = head.getBoundingClientRect(); // pull the plate up under the header buttons so the sheet gets the dead band back
      if (hb.height > 0 && plate.getBoundingClientRect().top - hb.bottom > 12) { root.style.alignItems = "flex-start"; plate.style.marginTop = Math.round(hb.bottom + 8) + "px"; }
      const pr = plate.getBoundingClientRect(), vh = (doc.documentElement && doc.documentElement.clientHeight) || 800, top = Math.min(Math.round(pr.bottom) + 6, vh - 230);
      popup = css(doc.createElement("div"), "position:fixed;left:3%;right:3%;top:" + top + "px;bottom:4rem;overflow:auto;z-index:60;background:#f3e6cc;border:2px solid #2f5a44;border-radius:8px;padding:.25rem;box-shadow:0 -4px 14px #0007");
    } else popup = css(doc.createElement("div"), "position:absolute;left:6%;right:6%;bottom:4%;max-height:46%;overflow:auto;z-index:5;background:#f3e6cc;border:2px solid #2f5a44;border-radius:8px;padding:.3rem;box-shadow:0 4px 14px #0007");
    popup.dataset.for = it.id; popup.id = "region-cluster-list"; popup.setAttribute("role", "list");
    const hd = css(doc.createElement("div"), "display:flex;justify-content:space-between;align-items:center;font-size:.8rem;padding:0 .3rem;color:#1f3a2c"); const t = doc.createElement("span"); t.textContent = it.type === "cluster" ? it.label : STR.heading;
    const x = css(doc.createElement("button"), "font:inherit;cursor:pointer;border:0;background:none;color:#1f3a2c;min-width:40px;min-height:40px"); x.type = "button"; x.textContent = "Close"; x.addEventListener("click", closePopup); hd.append(t, x); popup.appendChild(hd);
    const grid = sheet ? css(doc.createElement("div"), "display:grid;grid-template-columns:1fr 1fr;gap:3px") : popup;
    for (const m of sortByName(it.members, (q) => q.label)) {
      const b = css(doc.createElement("button"), "display:block;width:100%;text-align:left;font:inherit;font-size:.82rem;cursor:pointer;padding:.35rem .5rem;min-height:40px;background:#e4eadc;color:#1f3a2c;border:1px solid #2f5a44;border-radius:6px;margin-top:" + (sheet ? "0" : "3px") + (sheet ? ";overflow:hidden;text-overflow:ellipsis;white-space:nowrap" : ""));
      b.type = "button"; b.dataset.person = m.ref; b.setAttribute("role", "listitem"); b.textContent = m.role ? `${m.label}, ${m.role}` : m.label;
      b.addEventListener("click", () => { closePopup(); travelTo(m.id); });
      grid.appendChild(b);
    }
    if (sheet) popup.appendChild(grid);
    (sheet ? root : plate).appendChild(popup);
    if (sheet) { // the help line gives way to the sheet, and the list shows whole rows only (no row cut by the border)
      hint.dataset.sheetHid = "1"; hint.style.display = "none";
      const first = grid.firstElementChild;
      if (first) {
        const rowH = first.getBoundingClientRect().height + 3, gt = grid.getBoundingClientRect().top - popup.getBoundingClientRect().top, avail = popup.getBoundingClientRect().height - gt - 2, rows = Math.max(1, Math.floor((avail + 3) / rowH));
        const full = popup.getBoundingClientRect().height; popup.style.bottom = "auto"; popup.style.boxSizing = "border-box"; popup.style.paddingBottom = "0"; popup.style.height = Math.min(full, Math.ceil(gt + rows * rowH - 3 + 2)) + "px";
        if (grid.scrollHeight > 0 && popup.scrollHeight > popup.clientHeight + 2) { // overflow: a bottom fade plus a "+N more" line
          const cue = css(doc.createElement("div"), "position:sticky;bottom:0;height:34px;margin-top:-34px;display:flex;align-items:flex-end;justify-content:center;pointer-events:none;background:linear-gradient(to bottom,#f3e6cc00,#f3e6cc 85%);font-size:.75rem;color:#1f3a2c;padding-bottom:2px");
          cue.dataset.more = "1"; popup.appendChild(cue);
          const upd = () => { const pb = popup.getBoundingClientRect().bottom, n = [...grid.children].filter((e) => e.getBoundingClientRect().bottom > pb + 1).length; cue.textContent = n ? `+${n} more, scroll` : ""; cue.style.visibility = n ? "visible" : "hidden"; };
          popup.addEventListener("scroll", upd); upd();
        }
      }
    }
  }
  /** On a phone the plate is narrower than the screen's pin labels reach: slide any pin that would cross the screen edge back inside (margin only, so desktop is untouched). */
  function clampPins() {
    const W = (doc.documentElement && doc.documentElement.clientWidth) || 0;
    clampPinList(pinEls.values(), W, !(!W || W > 700 || root.hidden || lay));
  }
  function placePerson(p, b, f) {
    if (!b) {
      b = css(doc.createElement("button"), "position:absolute;font:inherit;font-size:.72rem;cursor:pointer;white-space:nowrap;padding:.08rem .4rem;border-radius:10px;border:1.5px solid #2f5a44;background:#e4eadc;color:#1f3a2c;z-index:1");
      b.type = "button"; b.dataset.pin = p.id; b.dataset.kind = "person"; b.dataset.found = "1";
      const ic = doc.createElement("span"); ic.className = "person-icon"; ic.style.cssText = "display:inline-block;margin-right:.3em;vertical-align:-1px"; ic.innerHTML = personIconSvg;
      const nm = doc.createElement("span"); nm.textContent = p.label; nm.className = "person-name";
      b.append(ic, nm);
      if (p.season === "S2") { const t = doc.createElement("span"); t.textContent = "S2"; t.className = "person-season"; t.style.cssText = "margin-left:.35em;padding:0 .25em;font-size:.6rem;background:#2f5a44;color:#e4eadc;border-radius:3px"; b.append(t); }
      b.addEventListener("click", () => travelTo(p.id));
      plate.appendChild(b); pinEls.set(p.id, b);
    }
    const u = toPlate(p.x, p.z), k = f ? f.k : 0, col = Math.floor(k / 4), row = k % 4; // pins that share a spot fan out in columns of four
    b.style.left = `calc(${(u.u * 100).toFixed(3)}% + ${col * 96}px)`; b.style.top = `calc(${(u.v * 100).toFixed(3)}% + ${row * 18}px)`;
    b.style.transform = "translate(-50%,-100%)";
    b.setAttribute("aria-label", `${PSTR.travel} ${p.label}${p.role ? ", " + p.role : ""}`);
    b.title = p.role ? `${p.label}: ${p.role}` : p.label;
    b.hidden = !peopleOn; b.style.display = peopleOn && b.dataset.clustered !== "1" ? "" : "none";
  }
  function buildPeopleList() { // the town map panel: a People section (toggle + one button per figure)
    const list = figs();
    if (!peopleList || !crowd() || crowd().namedRev === listRev) return;
    listRev = crowd().namedRev;
    peopleList.textContent = "";
    for (const f of sortByName(list, (q) => q.name || q.id)) {
      const li = doc.createElement("li"), b = doc.createElement("button");
      b.type = "button"; b.dataset.person = f.id; b.className = "map-person";
      const ic = doc.createElement("span"); ic.className = "person-icon"; ic.innerHTML = personIconSvg; ic.style.marginRight = ".4em";
      const nm = doc.createElement("span"); nm.className = "map-name"; nm.textContent = f.name || f.id;
      b.append(ic, nm);
      if (f.season === "S2") { const t = doc.createElement("span"); t.className = "person-season"; t.textContent = "S2"; t.style.cssText = "margin-left:.4em;font-size:.65rem;opacity:.75"; b.append(t); }
      b.addEventListener("click", () => travelTo("person:" + f.id));
      li.appendChild(b); peopleList.appendChild(li);
    }
  }
  function placeHere() {
    const c = app.controls, p = c && c.pose ? c.pose() : { x: 0, z: 0 };
    const u = toPlate(p.x, p.z);
    hereEl.style.left = Math.max(0, Math.min(1, u.u)) * 100 + "%"; hereEl.style.top = Math.max(0, Math.min(1, u.v)) * 100 + "%";
    hereEl.dataset.x = p.x.toFixed(2); hereEl.dataset.z = p.z.toFixed(2);
  }

  // ---- the Region button in the town map's panel ----
  function addButton() {
    if (btn) return;
    const panel = doc.getElementById("map-panel");
    if (!panel) return;
    btn = doc.createElement("button");
    btn.type = "button"; btn.id = "region-btn"; btn.className = "map-back"; btn.textContent = STR.button;
    btn.addEventListener("click", () => api.open());
    const backBtn = panel.querySelector(".map-back");
    panel.insertBefore(btn, backBtn || null);
    peopleBox = doc.createElement("div"); peopleBox.id = "map-people"; peopleBox.style.cssText = "margin:.5rem 0";
    peopleBtn = doc.createElement("button"); peopleBtn.type = "button"; peopleBtn.id = "map-people-toggle"; peopleBtn.className = "map-toggle"; peopleBtn.setAttribute("aria-pressed", "true"); peopleBtn.setAttribute("aria-controls", "map-people-list"); peopleBtn.textContent = PSTR.on;
    peopleBtn.addEventListener("click", () => api.setPeople(!peopleOn));
    peopleList = doc.createElement("ul"); peopleList.id = "map-people-list"; peopleList.style.cssText = "list-style:none;margin:.3rem 0 0;padding:0;max-height:34vh;overflow:auto";
    peopleBox.append(peopleBtn, peopleList);
    panel.insertBefore(peopleBox, backBtn || null);
    buildPeopleList();
  }

  function setModal(on) { const m = app.map && app.map.ui && app.map.ui.root; if (m) m.inert = on; }
  function pushEsc() {
    const input = app.controls && app.controls.input;
    if (removeEsc || !input || typeof input.pushEsc !== "function") return;
    removeEsc = input.pushEsc(() => { if (!isOpen) return false; if (popup) { closePopup(); return true; } api.leave(); return true; });
  }
  function popEsc() { if (removeEsc) { removeEsc(); removeEsc = null; } }

  function show(on) {
    isOpen = on;
    root.hidden = !on; root.style.display = on ? "flex" : "none"; doc.body.classList.toggle("map-open", !!on);
    setModal(on);
    if (on) { pushEsc(); h2.focus({ preventScroll: true }); } else popEsc();
  }

  function travelTo(id) {
    let p = pins.find((q) => q.id === id);
    if (!p && id.startsWith("person:")) p = peoplePins(figs().filter((f) => "person:" + f.id === id), { clear })[0]; // the town map list works before the region was opened
    if (!p || !p.found || travel || modeNow() !== "MAP") return false;
    if (p.kind === "person") { const f = figs().find((q) => "person:" + q.id === id); if (f) p = { ...p, x: f.x, z: f.z, arrive: personApproach(f, { clear }) }; } // meet them where they are now
    travel = { phase: "out", t: 0, pin: p };
    bus("region:travel", { id: p.id });
    return true;
  }
  function arrive(p) {
    show(false);
    const c = app.controls;
    if (app.map && app.map.ui) app.map.ui.closeCard(false);
    if (app.mode) { app.mode.request("FLY_UP"); } // MAP -> FLY_UP (the map starts its flight) ...
    if (c && c.setPose) c.setPose({ x: p.arrive.x, z: p.arrive.z, yaw: p.arrive.yaw, pitch: 0 });
    if (app.mode) app.mode.request("WALK"); // ... cut short at once: no camera flight, the fade covers the cut
    lastTravel = { id: p.id, x: p.arrive.x, z: p.arrive.z, yaw: p.arrive.yaw };
    bus("region:arrive", { id: p.id });
  }

  const api = {
    isOpen: () => isOpen,
    pins: () => pins,
    open() {
      if (modeNow() !== "MAP" || isOpen || travel) return false;
      if (app.map && app.map.ui) app.map.ui.closeCard(false);
      build(); placePins(); placeHere(); show(true); layW = -1; relayout(); clampPins();
      return true;
    },
    /** Back to the town map (M or the button). */
    close() { if (!isOpen) return false; show(false); const m = app.map; if (m && m.ui && m.ui.focusHeading) m.ui.focusHeading(); return true; },
    /** Esc: leave the region and the map, back to WALK where you were. */
    leave() { if (!isOpen) return false; show(false); return !!(app.map && app.map.close()); },
    /** The M key while in MAP: first M opens the region, the next one returns to the town map. True when handled. */
    onM() { if (travel) return true; if (isOpen) return api.close(); return api.open(); },
    travelTo,
    /** People on/off: the pins on the region plate and the list in the town map panel. */
    setPeople(on) {
      peopleOn = !!on;
      for (const b of [regionPeopleBtn, peopleBtn]) if (b) { b.setAttribute("aria-pressed", peopleOn ? "true" : "false"); b.textContent = peopleOn ? PSTR.on : PSTR.off; }
      for (const [id, b] of pinEls) if (id.startsWith("person:")) { b.hidden = !peopleOn; b.style.display = peopleOn && b.dataset.clustered !== "1" ? "" : "none"; }
      for (const c of clusterEls.values()) { c.hidden = !peopleOn; c.style.display = peopleOn ? "" : "none"; }
      if (!peopleOn) closePopup();
      if (peopleList) { peopleList.hidden = !peopleOn; }
      return peopleOn;
    },
    people: () => peopleOn,
    update(dt) {
      if (!btn && !panelTried) { addButton(); panelTried = !!btn; }
      if (!rowDone) rowDone = addRow();
      if (peopleList && modeNow() === "MAP") buildPeopleList();
      if (isOpen && modeNow() !== "MAP") show(false);
      // stood on a halt platform -> that halt is found (saved once as halt:<id>); checked 4x a second
      stoodT += dt;
      if (stoodT >= 0.25 && modeNow() === "WALK" && app.controls && app.controls.pose) {
        stoodT = 0;
        const hs = haltLayout();
        if (hs) {
          const p = app.controls.pose();
          for (let i = 0; i < hs.length; i++) if (!stoodNow.has(hs[i].id) && onPlatform(hs[i], p.x, p.z)) { stoodNow.add(hs[i].id); if (app.store && app.store.addFound) app.store.addFound(STOOD_KEY + hs[i].id); }
        }
      }
      if (travel) {
        travel.t += Math.max(0, dt);
        const k = Math.min(1, travel.t / FADE_SECONDS);
        if (travel.phase === "out") {
          fade.style.opacity = String(k);
          if (k >= 1) { arrive(travel.pin); travel.phase = "in"; travel.t = 0; }
        } else {
          fade.style.opacity = String(1 - k);
          if (k >= 1) { fade.style.opacity = "0"; travel = null; }
        }
      }
    },
    state: () => ({ open: isOpen, travelling: travel ? travel.phase : null, last: lastTravel, reduced: reduced(), pins: pins.map((p) => ({ id: p.id, kind: p.kind, found: p.found, text: pinText(p), x: p.x, z: p.z, arrive: p.arrive })), stood: [...stoodNow] }),
    dispose() { popEsc(); closePopup(); root.remove(); fade.remove(); if (btn) btn.remove(); },
  };

  let rowDone = false;
  const addRow = () => {
    const add = app.hooks && app.hooks.get && app.hooks.get("help.addRow");
    return add ? !!add({ id: "region", keys: ["M", "M"], action: "Region map" }, "home") : false;
  };

  if (!trainData) {
    fetch("data/train.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((d) => { trainData = d; if (isOpen) { build(); placePins(); } }).catch(() => {});
  }
  if (win.addEventListener) win.addEventListener("resize", () => { if (isOpen) { relayout(); clampPins(); } });
  if (app.hooks) app.hooks.register("region.state", api.state);
  return api;
}
