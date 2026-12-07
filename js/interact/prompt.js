// js/interact/prompt.js (WP8, P3-02): what the bottom prompt names and its words. pick.js chooses (places always; other kinds join
// with addProvider). current() = the picked record, kind() = "place" | "talk" | "landmark" | "board" | null.
import { CONE_DEG } from "./places.js";
import { TALK_RADIUS } from "./pick.js";
import { displaySub } from "./places.js";
import { createPicker, placeProvider } from "./pick.js";
import { STR } from "./strings.js";

/** Words for a place: {id, key, action, label, sub, coming, text}. `text` is the one line a screen reader hears. */
export function promptModel(place) {
  const coming = place.status === "coming" || !place.href;
  const read = place.kind === "building";
  const action = coming ? STR.coming : read ? STR.keyRead(place.label) : STR.keyOpen;
  return {
    id: place.id,
    kind: place.kind,
    coming,
    key: coming ? null : "E",
    action,
    label: place.label,
    sub: displaySub(place),
    text: coming ? `${place.label} · ${STR.coming}` : action,
  };
}

/** createPrompter({places, pose(), enabled(), show(model|null), providers?}) -> {update(), current(), kind(), model(), reset(), addProvider(p), picker}. */
export function createPrompter({ places, pose, enabled, show, providers = [] }) {
  const picker = createPicker([placeProvider(places, promptModel), ...providers]);
  let cur = null; // picked record (a place for kind "place")
  let curKind = null;
  let model = null;
  const set = (hit) => {
    const id = hit ? hit.id : null, kind = hit ? hit.kind : null;
    if (id === (cur && cur.id) && kind === curKind) return;
    cur = hit ? hit.ref : null;
    curKind = kind;
    model = hit ? picker.model(hit) : null;
    if (typeof show === "function") show(model);
  };
  return {
    picker,
    addProvider: (p) => picker.add(p),
    update() {
      const p = pose();
      if (!p || (typeof enabled === "function" && !enabled())) return set(null);
      let hit = picker.pick(p, cur ? { kind: curKind, id: cur.id } : null);
      // Press landmarks ignore facing for activation. Compare them with people on
      // the same distance/angle scale so their large radii cannot swallow a talk.
      if (hit && (hit.kind === "talk" || hit.kind === "landmark")) {
        const candidates = picker.providers().filter((q) => q.kind === "talk" || q.kind === "landmark")
          .map((q) => q.pick(p, curKind === q.kind && cur ? cur.id : null)).filter(Boolean);
        const score = (h) => h.dist / TALK_RADIUS + h.angle / CONE_DEG;
        hit = candidates.reduce((a, h) => score(h) < score(a) ||
          (score(h) === score(a) && h.kind === "talk") ? h : a, hit);
      }
      set(hit);
    },
    current: () => cur,
    kind: () => curKind,
    model: () => model,
    reset: () => set(null),
  };
}
