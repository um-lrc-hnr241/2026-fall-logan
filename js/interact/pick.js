// js/interact/pick.js (P3-02): the one prompt picker (master C18). Providers {kind, pick(pose, currentId) -> hit|null, model(ref)} keep
// their own hysteresis; hit = {kind, id, ref, dist, angle, score}. Lowest score wins; hits within TIE_M of the best resolve
// place > talk > landmark/board; the current pick stays unless beaten by SWITCH_MARGIN. Ground distance only: pose.y is never read.
import { pickPlace, angleTo, CONE_DEG, KEEP_CONE_DEG, SWITCH_MARGIN } from "./places.js";

export const TIE_M = 0.5;
export const PRIORITY = Object.freeze({ place: 0, station: 0, talk: 1, landmark: 2, board: 2 });
export const TALK_RADIUS = 3.5, TALK_KEEP = 4.5;

export function placeProvider(places, model) {
  return {
    kind: "place",
    pick(pose, id) {
      const h = pickPlace(places, pose, id);
      return h && { kind: "place", id: h.place.id, ref: h.place, dist: h.dist, angle: h.angle, score: h.score };
    },
    model,
  };
}

/** opts {kind, items() -> [{id, x, z}], radius, keep, coneDeg, keepConeDeg, model(item), point(item), enabled()}. */
export function radialProvider(o) {
  const { kind, items, radius = TALK_RADIUS, keep: kr = TALK_KEEP, coneDeg = CONE_DEG, keepConeDeg = KEEP_CONE_DEG, model } = o;
  const point = o.point || ((it) => it);
  return {
    kind,
    pick(pose, id) {
      if (o.enabled && !o.enabled()) return null;
      let best = null, kept = null;
      for (const it of items()) {
        const pt = point(it), dist = Math.hypot(pose.x - pt.x, pose.z - pt.z), angle = angleTo(pose, pt.x, pt.z);
        const h = { kind, id: it.id, ref: it, dist, angle, score: dist / radius + angle / coneDeg };
        if (it.id === id && dist <= kr && angle <= keepConeDeg) kept = h;
        if (dist <= radius && angle <= coneDeg && (!best || h.score < best.score)) best = h;
      }
      return kept && (!best || best.id === kept.id || best.score + SWITCH_MARGIN >= kept.score) ? kept : best;
    },
    model,
  };
}

export function createPicker(providers = []) {
  const list = [...providers], rank = (k) => (k in PRIORITY ? PRIORITY[k] : 9);
  return {
    add: (p) => (list.includes(p) || list.push(p), p),
    providers: () => list.slice(),
    pick(pose, cur = null) {
      const hits = list.map((p) => p.pick(pose, cur && cur.kind === p.kind ? cur.id : null)).filter(Boolean);
      if (!hits.length) return null;
      let best = hits.reduce((a, h) => (h.score < a.score ? h : a));
      for (const h of hits) if (Math.abs(h.dist - best.dist) <= TIE_M && rank(h.kind) < rank(best.kind)) best = h;
      // a person beats a place: a talk hit in range always outranks the train's board prompt, whatever the scores
      if (best.kind === "board") for (const h of hits) if (h.kind === "talk" && (best.kind !== "talk" || h.score < best.score)) best = h;
      const kept = cur && hits.find((h) => h.kind === cur.kind && h.id === cur.id);
      return kept && !(best.kind === "talk" && kept.kind === "board") && best.score + SWITCH_MARGIN >= kept.score ? kept : best;
    },
    model(hit) { const p = hit && list.find((q) => q.kind === hit.kind); return p && p.model ? p.model(hit.ref) : null; },
  };
}
