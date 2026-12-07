// js/ui/locations.js: the Locations menu. A searchable list of every place on the site (town buildings and member hosts, train halts,
// landmarks, the named cast), each one travelable from here whether or not it has been found. The list builder is pure (node tests);
// initLocations(app) adds the DOM panel. Opens from the HUD "Locations" button or the F key; Esc closes; Enter / click travels.
import { sortByName, landmarkApproach, haltStand, STOOD_KEY, SWEETWATER } from "../map/region.js";
import { personApproach, solidsClear } from "../map/people.js";
import { distanceToCollider } from "../world/layout.js";
import { placeName } from "../map/strings.js";
import { walkable as groundWalkable } from "../world/height.js";
import { LIMITS } from "../world/biome-data.js";

export const KINDS = Object.freeze({ town: "Town", halt: "Train stops", landmark: "Landmarks", person: "People" });
export const KIND_LABEL = Object.freeze({ town: "Town", halt: "Train stop", landmark: "Landmark", person: "Person" });
export const OPEN_KEY = "KeyF";
export const STR = Object.freeze({
  button: "Locations", heading: "Locations", search: "Search locations", placeholder: "Search places, stops, landmarks, people",
  none: "Nothing matches", visited: "Visited", hint: "Press F or click Locations to jump anywhere", close: "Close", help: "Jump to any location",
});

const EP = /\bS(\d)E(\d+)\b/;
/** "S1E10" from free text, else "". */
export const episodeOf = (...texts) => { for (const t of texts) { const m = EP.exec(String(t || "")); if (m) return m[0]; } return ""; };

const cap = (t) => t.replace(/^./, (c) => c.toUpperCase());
/** "Fort Forlorn Hope (the stockade)": the id's own name first (it is what visitors search for), the in-world label after it. */
export function landmarkName(it) {
  const label = String(it.label || it.id), idName = String(it.id).split("-").map(cap).join(" ");
  const bare = (t) => t.toLowerCase().replace(/^the /, "").replace(/[^a-z0-9]+/g, " ").trim();
  return bare(label) === bare(idName) ? cap(label.replace(/^the /, "")) : `${idName} (${label})`;
}

/**
 * Pure. data: {places (layout place records), approach(id), stops, haltLayout, items (normalized landmarks), figures (cast.json figures or live sim figures),
 * walkable}. Returns a flat list: [{id, kind, name, detail, episode, pose:{x,z,yaw,pitch}, key}] in group order Town, halts, landmarks, people.
 */
export function buildLocations({ places = [], approach = null, stops = [], haltLayout = null, items = [], figures = [], walkable, clear } = {}) {
  const out = [];
  const opt = { walkable, clear };
  for (const p of places) {
    const a = approach ? approach(p.id) : { x: p.x, z: p.z, yaw: 0 };
    out.push({ id: "town:" + p.id, ref: p.id, kind: "town", name: placeName(p), detail: p.kind === "host" ? (p.character ? "Host, " + p.character : "Host") : (p.sub || ""),
      episode: episodeOf(p.sub, p.note, p.label), pose: { x: a.x, z: a.z, yaw: a.yaw || 0, pitch: 0 } });
  }
  for (const s of stops) {
    out.push({ id: "halt:" + s.id, ref: s.id, kind: "halt", name: s.label, detail: "", episode: "", pose: haltStand(s, haltLayout) });
  }
  for (const it of items) {
    const pos = it.pos || [it.x, it.z], at = { ...it, x: pos[0], z: pos[1], radius: it.radius || 6 };
    out.push({ id: "landmark:" + it.id, ref: it.id, kind: "landmark", name: landmarkName(it), detail: "",
      episode: episodeOf(it.card && it.card.title, it.card && it.card.body), pose: landmarkApproach(at, walkable || undefined) });
  }
  for (const f of sortByName(figures, (q) => q.name || q.id)) {
    const anchor = f.anchor || [f.x, f.z], fig = { x: f.x ?? anchor[0], z: f.z ?? anchor[1], yaw: f.yaw ?? (((f.face ?? 0) * Math.PI) / 180) };
    out.push({ id: "person:" + f.id, ref: f.id, kind: "person", name: f.name || f.id, detail: f.role || "", episode: f.season === "S2" ? "S2" : "S1", pose: personApproach(fig, opt) });
  }
  return out;
}

export const NARROW_BACKOFF = 3; // m a town arrival steps back on a portrait screen (the vertical field of view is wide, the horizontal one is not)
/**
 * Pure. On a narrow screen (aspect < 1) move the arrival pose back along its view direction (up to NARROW_BACKOFF m, trying shorter steps)
 * so the whole host or door is in frame. `ok(x, z)` says the spot is free (street, no collider). Wide screens and blocked spots keep the pose.
 */
export function narrowBackoff(pose, aspect, ok = () => true) {
  if (!(aspect < 1)) return pose;
  const bx = Math.sin(pose.yaw || 0), bz = Math.cos(pose.yaw || 0); // opposite of forward (-sin yaw, -cos yaw)
  for (let d = NARROW_BACKOFF; d >= 1; d -= 0.5) {
    const x = pose.x + bx * d, z = pose.z + bz * d;
    if (ok(x, z)) return { ...pose, x, z };
  }
  return pose;
}

/** Pure. Case-insensitive; every word must appear in the name, kind label, detail or episode. */
export function filterLocations(list, q) {
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((l) => { const hay = `${l.name} ${KIND_LABEL[l.kind]} ${KINDS[l.kind]} ${l.detail} ${l.episode}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
}

/** Pure. Index in `rows` (display order) of the best match for q: names starting with the query first, then the shortest name. 0 when q is empty. */
export function bestMatch(rows, q) {
  const s = String(q || "").trim().toLowerCase();
  if (!s || !rows.length) return 0;
  let best = 0, bs = Infinity;
  rows.forEach((l, i) => { const n = l.name.toLowerCase(), core = n.split(" (")[0], sc = (n === s ? 0 : n.startsWith(s) ? 1 : n.includes(s) ? 2 : 3) * 1000 + core.length; if (sc < bs) { bs = sc; best = i; } });
  return best;
}

/** Pure. Group a flat list by kind in menu order: [{kind, title, rows}] (empty groups dropped). */
export function groupLocations(list) {
  return Object.keys(KINDS).map((k) => ({ kind: k, title: KINDS[k], rows: list.filter((l) => l.kind === k) })).filter((g) => g.rows.length);
}

const CSS = `
#locations { position: fixed; inset: 0; z-index: 54; display: flex; align-items: flex-start; justify-content: flex-start; padding: 1rem; box-sizing: border-box;
  background: rgba(5,7,15,.55); font: 400 1rem/1.35 Georgia, "Times New Roman", serif; color: #f4efe0; }
#locations[hidden] { display: none; }
#locations .loc-card { width: min(26rem, 100%); max-height: calc(100vh - 2rem); max-height: calc(100dvh - 2rem); display: flex; flex-direction: column; box-sizing: border-box; padding: .8rem;
  background: rgba(11,16,32,.96); border: 1px solid rgba(255,217,138,.7); border-radius: 8px; box-shadow: 0 8px 30px rgba(0,0,0,.6); }
#locations .loc-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: .5rem; }
#locations h2 { margin: 0; font-size: 1rem; letter-spacing: .2em; text-transform: uppercase; color: #ffd98a; }
#locations .loc-x { font: inherit; cursor: pointer; color: #ffd98a; background: none; border: 1px solid rgba(255,217,138,.6); border-radius: 4px; padding: .1rem .6rem; }
#locations input { font: inherit; width: 100%; box-sizing: border-box; padding: .5rem .6rem; color: #f4efe0; background: #1a2036; border: 1px solid rgba(255,217,138,.6); border-radius: 4px; }
#locations .loc-list { overflow: auto; margin-top: .5rem; min-height: 0; }
#locations h3 { margin: .7rem 0 .2rem; font-size: .75rem; letter-spacing: .18em; text-transform: uppercase; color: #e0c68e; }
#locations ul { list-style: none; margin: 0; padding: 0; }
#locations .loc-row { display: flex; width: 100%; gap: .5rem; align-items: baseline; text-align: left; font: inherit; cursor: pointer; color: inherit; background: none; border: 0; border-radius: 4px; padding: .35rem .5rem; }
#locations .loc-row:hover, #locations .loc-row[aria-selected="true"] { background: rgba(255,217,138,.2); outline: 1px solid rgba(255,217,138,.6); }
#locations .loc-name { flex: 1 1 auto; }
#locations .loc-kind, #locations .loc-ep { font-size: .72rem; color: #e0c68e; white-space: nowrap; }
#locations .loc-ep { border: 1px solid rgba(224,198,142,.6); border-radius: 3px; padding: 0 .3em; }
#locations .loc-tick { color: #9fd49a; font-size: .8rem; }
#locations .loc-none { padding: .8rem .5rem; color: #e8e4d8; }
@media (max-width: 600px) { #locations { padding: .5rem; } }
@media (max-width: 700px), (max-height: 520px) { #locations .loc-x { min-height: 40px; } #locations .loc-row { min-height: 40px; align-items: center; } #locations input { min-height: 40px; } }
`;

export function initLocations(app, env = {}) {
  const win = env.win || (typeof window !== "undefined" ? window : undefined);
  const doc = env.doc || (typeof document !== "undefined" ? document : undefined);
  const modeNow = () => (app.mode ? app.mode.current : "LANDING");
  let fresh = false, list = [], loaded = false, isOpen = false, sel = 0, shown = [], removeEsc = null, cast = null, train = null, query = "";
  const state = { open: false };
  const api = { isOpen: () => isOpen, state: () => ({ open: isOpen, count: list.length, shown: shown.length, query }), all: () => list, travel: (id) => travelTo(id), open: () => open(), close: () => close(), search: (q) => { if (input) { input.value = q; onInput(); } } };
  if (!doc) return api;

  let wallsCache = null;
  const clear = (x, z) => {
    if (!solidsClear(x, z)) return false;
    if (!app.layout || !app.layout.crowdObstacles) return true;
    if (!wallsCache) wallsCache = app.layout.crowdObstacles().filter((c) => c.top === undefined || c.top === Infinity);
    return wallsCache.every((c) => distanceToCollider(c, x, z) >= 0.5);
  };

  const fetchJson = (u) => fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const dataReady = Promise.all([fetchJson("data/cast.json"), fetchJson("data/train.json")]).then(([c, t]) => { cast = c; train = t; });

  const visitedSet = () => {
    const s = new Set();
    const st = app.store;
    for (const id of (st && st.visited ? st.visited() : [])) s.add("town:" + id);
    for (const id of (st && st.found ? st.found() : [])) { s.add("landmark:" + id); if (id.startsWith(STOOD_KEY)) s.add("halt:" + id.slice(STOOD_KEY.length)); }
    for (const id of (app.landmarks && app.landmarks.foundIds ? app.landmarks.foundIds() : [])) s.add("landmark:" + id);
    s.add("halt:" + SWEETWATER);
    return s;
  };

  function rebuild() {
    const crowd = app.world && app.world.crowd;
    const live = new Map(((crowd && crowd.namedFigures && crowd.namedFigures()) || []).map((f) => [f.id, f]));
    const figures = ((cast && cast.figures) || []).map((f) => { const l = live.get(f.id); return l ? { ...f, x: l.x, z: l.z, yaw: l.yaw } : f; });
    list = buildLocations({
      places: app.layout ? app.layout.places() : [], approach: app.layout ? (id) => app.layout.approach(id) : null,
      stops: (train && train.stops) || [], haltLayout: (app.train && app.train.halts && app.train.halts.halts) || null,
      items: (app.landmarks && app.landmarks.items) || [], figures, clear,
    });
    loaded = true;
  }

  const root = doc.createElement("div");
  root.id = "locations"; root.hidden = true; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", STR.heading); root.setAttribute("data-no-game-keys", "");
  const st = doc.createElement("style"); st.textContent = CSS; doc.head.appendChild(st);
  const card = doc.createElement("div"); card.className = "loc-card";
  const head = doc.createElement("div"); head.className = "loc-head";
  const h2 = doc.createElement("h2"); h2.textContent = STR.heading;
  const x = doc.createElement("button"); x.type = "button"; x.className = "loc-x"; x.textContent = STR.close; x.setAttribute("aria-label", STR.close);
  head.append(h2, x);
  const input = doc.createElement("input"); input.type = "search"; input.id = "locations-search"; input.placeholder = STR.placeholder; input.setAttribute("aria-label", STR.search); input.autocomplete = "off"; input.spellcheck = false;
  const body = doc.createElement("div"); body.className = "loc-list"; body.id = "locations-list"; body.setAttribute("role", "listbox");
  card.append(head, input, body); root.appendChild(card); doc.body.appendChild(root);

  function render() {
    const seen = visitedSet();
    shown = groupLocations(filterLocations(list, query)).flatMap((g) => g.rows); // display order, so sel is the on-screen index
    if (fresh) { sel = bestMatch(shown, query); fresh = false; }
    body.textContent = "";
    if (!shown.length) { const p = doc.createElement("p"); p.className = "loc-none"; p.textContent = STR.none; body.appendChild(p); return; }
    sel = Math.max(0, Math.min(sel, shown.length - 1));
    let i = 0;
    for (const g of groupLocations(shown)) {
      const h = doc.createElement("h3"); h.textContent = g.title; body.appendChild(h);
      const ul = doc.createElement("ul");
      for (const l of g.rows) {
        const idx = i++, li = doc.createElement("li"), b = doc.createElement("button");
        b.type = "button"; b.className = "loc-row"; b.dataset.loc = l.id; b.dataset.kind = l.kind; b.dataset.idx = String(idx); b.setAttribute("role", "option"); b.tabIndex = -1;
        b.setAttribute("aria-selected", idx === sel ? "true" : "false");
        const n = doc.createElement("span"); n.className = "loc-name"; n.textContent = l.name; b.appendChild(n);
        const k = doc.createElement("span"); k.className = "loc-kind"; k.textContent = l.detail && l.kind === "person" ? l.detail : KIND_LABEL[l.kind]; b.appendChild(k);
        if (l.episode) { const e = doc.createElement("span"); e.className = "loc-ep"; e.textContent = l.episode; b.appendChild(e); }
        if (seen.has(l.id)) { const t = doc.createElement("span"); t.className = "loc-tick"; t.textContent = "✓"; t.setAttribute("aria-label", STR.visited); b.dataset.visited = "1"; b.appendChild(t); }
        b.addEventListener("click", () => travelTo(l.id));
        li.appendChild(b); ul.appendChild(li);
      }
      body.appendChild(ul);
    }
    const cur = body.querySelector('[aria-selected="true"]'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
  }
  function setSel(n) {
    if (!shown.length) return;
    sel = (n + shown.length) % shown.length;
    for (const b of body.querySelectorAll(".loc-row")) b.setAttribute("aria-selected", b.dataset.idx === String(sel) ? "true" : "false");
    const cur = body.querySelector('[aria-selected="true"]'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
  }
  function onInput() { query = input.value; sel = 0; fresh = true; render(); }
  input.addEventListener("input", onInput);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { setSel(sel + 1); e.preventDefault(); }
    else if (e.key === "ArrowUp") { setSel(sel - 1); e.preventDefault(); }
    else if (e.key === "Enter") { if (shown[sel]) travelTo(shown[sel].id); e.preventDefault(); }
  });
  x.addEventListener("click", () => close());
  root.addEventListener("pointerdown", (e) => { if (e.target === root) close(); });

  function open() {
    if (isOpen || modeNow() !== "WALK") return false;
    if (doc.pointerLockElement && doc.exitPointerLock) doc.exitPointerLock();
    if (app.controls && app.controls.input && app.controls.input.clear) app.controls.input.clear();
    dataReady.then(() => { rebuild(); if (isOpen) render(); });
    if (!loaded) rebuild();
    isOpen = true; root.hidden = false; doc.body.classList.add("locations-open"); query = ""; input.value = ""; sel = 0; render();
    const inp = app.controls && app.controls.input;
    if (inp && inp.pushEsc && !removeEsc) removeEsc = inp.pushEsc(() => { if (!isOpen) return false; close(); return true; });
    input.focus({ preventScroll: true });
    if (app.bus && app.bus.emit) app.bus.emit("locations:open", {});
    return true;
  }
  function close() {
    if (!isOpen) return false;
    isOpen = false; root.hidden = true; doc.body.classList.remove("locations-open");
    if (removeEsc) { removeEsc(); removeEsc = null; }
    if (doc.activeElement && root.contains(doc.activeElement)) doc.activeElement.blur();
    if (app.bus && app.bus.emit) app.bus.emit("locations:close", {});
    return true;
  }
  if (app.bus && typeof app.bus.on === "function") app.bus.on("mode:enter", (e) => { if (e && e.mode !== "WALK") close(); });
  function travelTo(id) {
    const l = list.find((q) => q.id === id);
    if (!l) return false;
    close();
    const c = app.controls;
    let pose = l.pose;
    if (l.kind === "person") { // walkers move: meet the figure where it is now, not where it was when the menu opened
      const crowd = app.world && app.world.crowd, live = crowd && crowd.namedFigures ? crowd.namedFigures().find((q) => q.id === l.ref) : null;
      if (live) pose = personApproach({ x: live.x, z: live.z, yaw: live.yaw }, { clear });
    }
    if (l.kind === "town" && win && win.innerHeight) pose = narrowBackoff(pose, win.innerWidth / win.innerHeight, (x, z) => clear(x, z) && groundWalkable(x, z, LIMITS.player));
    if (c && c.setPose) c.setPose({ x: pose.x, z: pose.z, yaw: pose.yaw, pitch: 0 });
    if (app.bus && app.bus.emit) app.bus.emit("locations:travel", { id: l.id, x: pose.x, z: pose.z });
    return true;
  }

  // F opens (the controls module may not exist yet: retry briefly); the Esc layer is pushed only while open
  let tries = 0, removeKey = null;
  const attach = () => {
    const inp = app.controls && app.controls.input;
    if (inp && inp.on) { removeKey = inp.on(OPEN_KEY, () => { if (isOpen) return; open(); }); return true; }
    return ++tries >= 200; // give up after ~20 s (200 tries at 100 ms): slow phones can take a while to boot 3D
  };
  if (!attach() && win && typeof win.setInterval === "function") { const t = win.setInterval(() => { if (attach()) win.clearInterval(t); }, 100); }
  api.dispose = () => { if (removeKey) removeKey(); root.remove(); };
  return api;
}
