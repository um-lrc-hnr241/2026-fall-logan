// js/map/people.js (cast27): pins for the named cast on the region map and the town map panel. Pure (no DOM, no three).
// A person pin is always available (no 'found' gate). Clicking it fast-travels the player to stand PERSON_STAND m in front of
// the figure, on walkable ground, facing them. Figures are read live ({x, z, yaw} of the sim figure: forward is (sin yaw, cos yaw)),
// so a walker is met where it is now.
import { walkable as groundWalkable, heightAt } from "../world/height.js";
import { LIMITS } from "../world/biome-data.js";
import { distanceToCollider } from "../world/layout.js";
import { allSolids } from "../world/solids.js";

export const PERSON_STAND = 3; // m in front of the figure
export const PEOPLE_KEY = "People";
export const STR = Object.freeze({ people: "People", on: "People: on", off: "People: off", travel: "Travel to" });

/** yaw that makes the walker's forward (-sin yaw, -cos yaw) point from (ax, az) at (tx, tz) (same as region.js yawToward). */
const yawToward = (ax, az, tx, tz) => Math.atan2(-(tx - ax), -(tz - az));

export const SOLID_MARGIN = 0.5; // m (player radius 0.4 + camera near plane 0.1) kept clear of every open-world solid (Mesa walls and furniture, ranch, buttes...)
/** True when (x, z) is at least `margin` m outside every open-world solid (solids.js, which includes the Mesa lab rects). */
export function solidsClear(x, z, margin = SOLID_MARGIN) {
  const all = allSolids();
  for (let i = 0; i < all.length; i++) if (distanceToCollider(all[i], x, z) < margin) return false;
  return true;
}

/**
 * Where the player stands to meet a figure: PERSON_STAND m in front of it (the way it faces), else the nearest clear angle around it.
 * `clear(x, z)` is an optional extra test (town walls); the ground test is the terrain walkable rule. Returns {x, z, yaw, pitch}.
 */
const SOLID_TALL = 30; // solids.js TALL: colliders carry top = ground + height + 30
const SIGHT_H = 1.4; // m: solids lower than this (desks, benches) do not hide a standing figure
/** True when no tall solid stands between (x, z) and the figure (a wall in between puts the visitor outside the room, looking at a flat wall). */
export function seesFigure(x, z, fx, fz) {
  const all = allSolids().filter((c) => c.top - SOLID_TALL - heightAt(c.cx ?? c.ax, c.cz ?? c.az) > SIGHT_H), n = Math.ceil(Math.hypot(fx - x, fz - z) / 0.05);
  for (let i = 0; i < n; i++) { // the last 0.5 m is skipped: the figure may stand against furniture
    const t = i / n, px = x + (fx - x) * t, pz = z + (fz - z) * t;
    if (Math.hypot(fx - px, fz - pz) < 0.5) break;
    for (let j = 0; j < all.length; j++) if (distanceToCollider(all[j], px, pz) < 0) return false;
  }
  return true;
}

export function personApproach(fig, { walkable = groundWalkable, clear = null } = {}) {
  for (const los of [true, false]) { const r = approachPass(fig, walkable, clear, los); if (r) return r; }
  return { x: fig.x, z: fig.z + PERSON_STAND, yaw: yawToward(fig.x, fig.z + PERSON_STAND, fig.x, fig.z), pitch: 0 };
}

function approachPass(fig, walkable, clear, los) {
  const ok = (x, z) => walkable(x, z, LIMITS.player) && solidsClear(x, z) && (!clear || clear(x, z)) && (!los || seesFigure(x, z, fig.x, fig.z));
  const base = Math.atan2(Math.cos(fig.yaw || 0), Math.sin(fig.yaw || 0)); // direction (in the x-z plane, atan2(z, x)) the figure faces
  for (const d of [PERSON_STAND, PERSON_STAND * 0.75, PERSON_STAND * 0.5, PERSON_STAND * 1.5, PERSON_STAND * 2, PERSON_STAND * 0.35]) {
    for (let k = 0; k < 24; k++) {
      const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12); // 0, +15, -15, +30 ... degrees
      const x = fig.x + Math.cos(a) * d, z = fig.z + Math.sin(a) * d;
      if (ok(x, z)) return { x, z, yaw: yawToward(x, z, fig.x, fig.z), pitch: 0 };
    }
  }
  return null;
}

/** One pin per named figure: [{id:"person:<id>", kind:"person", ref, label, season, role, x, z, found:true, arrive}]. */
export function peoplePins(figs, opts = {}) {
  return (figs || []).map((f) => ({
    id: "person:" + f.id, kind: "person", ref: f.id, label: f.name || f.id, season: f.season === "S2" ? "S2" : "S1", role: f.role || "",
    x: f.x, z: f.z, found: true, arrive: personApproach(f, opts),
  }));
}

/** Pins within `cell` metres of a group's first pin share that group; returns Map(pin id -> {k, n}) so the view can fan them out. */
export function clusterIndex(pins, cell = 60) {
  const groups = [], out = new Map();
  for (const p of pins) {
    const g = groups.find((q) => Math.hypot(q[0].x - p.x, q[0].z - p.z) <= cell);
    if (g) g.push(p); else groups.push([p]);
  }
  for (const g of groups) g.forEach((p, k) => out.set(p.id, { k, n: g.length }));
  return out;
}

export const NARROW_PLATE = 520; // drawn plate width (px) below which person pins cluster instead of fanning out
export const CLUSTER_PX = 28; // person pins closer than this on the drawn plate share one count badge
const PIN_H = 22, ICON_W = 22, GAP = 3;
const textW = (s) => Math.ceil(String(s).length * 6.7 + 20);

/**
 * Screen-space layout for the region plate (pure). Wide plates (>= NARROW_PLATE px) keep the metre fan-out: {mode:"fan", fan, items:[]}.
 * Narrow plates: person pins within CLUSTER_PX of a group's first pin become one count badge ("Mesa staff · 11" when a hub is near,
 * else "<n> people"); lone people are icon-only. Places are placed first and keep their spot as far as possible; every item is then
 * nudged (nearest free spot) so no two rects overlap and all stay inside the plate. Items: {id, type:"place"|"cluster"|"person",
 * label, members, x, y (anchor px, bottom-centre), dx, dy (nudge px), rect:{l,t,r,b}}. Computed once per open/resize, not per frame.
 */
export function layoutRegionPins({ places = [], people = [], plateW, proj, hubs = [], pinText = (p) => p.label } = {}) {
  if (!(plateW < NARROW_PLATE)) return { mode: "fan", fan: clusterIndex(people), items: [] };
  const groups = [];
  for (const p of people) {
    const q = proj(p), g = groups.find((e) => Math.hypot(e.x - q.x, e.y - q.y) <= CLUSTER_PX);
    if (g) g.members.push(p); else groups.push({ x: q.x, y: q.y, members: [p] });
  }
  const raw = [];
  for (const p of places) { const q = proj(p), l = pinText(p); raw.push({ id: p.id, type: "place", label: l, members: [p], x: q.x, y: q.y, w: textW(l) }); }
  groups.sort((a, b) => b.members.length - a.members.length);
  for (const g of groups) {
    const n = g.members.length;
    const cx = g.members.reduce((a, m) => a + m.x, 0) / n, cz = g.members.reduce((a, m) => a + m.z, 0) / n;
    const q = proj({ x: cx, z: cz });
    if (n === 1) { raw.push({ id: g.members[0].id, type: "person", label: g.members[0].label, members: g.members, x: q.x, y: q.y, w: ICON_W }); continue; }
    let best = null, bd = 220;
    for (const h of hubs) { const d = Math.hypot(h.x - cx, h.z - cz); if (d < bd) { bd = d; best = h; } }
    const label = (best ? best.name : n + " people") + (best ? " · " + n : "");
    raw.push({ id: "cluster:" + g.members[0].id, type: "cluster", label, members: g.members, x: q.x, y: q.y, w: textW(label) });
  }
  const cand = [[0, 0]];
  for (let r = 6; r <= 260; r += 6) for (let a = 0; a < 16; a++) { const t = (a / 16) * Math.PI * 2; cand.push([Math.round(Math.cos(t) * r * 1.3), Math.round(Math.sin(t) * r)]); }
  const hit = (a, b) => a.l < b.r + GAP && b.l < a.r + GAP && a.t < b.b + GAP && b.t < a.b + GAP;
  const placed = [];
  for (const it of raw) {
    const mk = (dx, dy) => ({ l: it.x + dx - it.w / 2, r: it.x + dx + it.w / 2, t: it.y + dy - PIN_H, b: it.y + dy });
    let pick = null;
    for (const [dx, dy] of cand) {
      const rc = mk(dx, dy);
      if (rc.l < 0 || rc.r > plateW || rc.t < 0 || rc.b > plateW) continue;
      if (placed.some((o) => hit(rc, o.rect))) continue;
      pick = { dx, dy, rect: rc }; break;
    }
    if (!pick) pick = { dx: 0, dy: 0, rect: mk(0, 0) };
    placed.push({ id: it.id, type: it.type, label: it.label, members: it.members, x: it.x, y: it.y, ...pick });
  }
  return { mode: "cluster", fan: null, items: placed };
}

export const personIconSvg = '<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false"><circle cx="5" cy="3" r="2.2" fill="currentColor"/><path d="M1 10a4 4 0 0 1 8 0z" fill="currentColor"/></svg>';
