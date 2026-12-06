// js/ui/compass.js (P3-14): a thin strip at the top centre, shown only once the player is far from town (landmarks.js decides "far").
// It shows N E S W, a town tick (the bearing back to the gate area, ORIGIN) and a dot per landmark already found.
// The strip covers SPAN degrees in front of you; marks outside it are not drawn. compassMarks() is pure.
import { ORIGIN } from "../world/biome-data.js";

export const SPAN = 180; // degrees visible across the strip
export const COMPASS_Z = 41;
const STYLE_ID = "logan-compass-style";
const CSS = `
#compass { position: fixed; left: 50%; top: .7rem; transform: translateX(-50%); width: min(24rem, 60vw); height: 1.7rem; pointer-events: none; overflow: hidden;
  background: rgba(20,14,10,.7); border: 1px solid rgba(255,192,98,.4); border-radius: 4px; font: 500 14px/1.7rem "Spectral NT", Georgia, serif; color: #f3e6c8; text-shadow: 0 1px 2px #000; }
#compass[hidden] { display: none; }
@media (max-width: 700px), (max-height: 520px) { #compass { top: 3.6rem; } }
#compass .cp-mid { position: absolute; left: 50%; top: 0; bottom: 0; width: 1px; background: rgba(255,217,138,.5); }
#compass .cp-mark { position: absolute; top: 0; transform: translateX(-50%); }
#compass .cp-card { color: #e0c68e; }
#compass .cp-town { color: #ffd98a; font-weight: 700; letter-spacing: .05em; }
#compass .cp-found { color: #ffd98a; font-size: .7em; }
`;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Bearing in radians, clockwise from north (-z), of the point (x, z) seen from pose. */
export const bearing = (pose, x, z) => Math.atan2(x - pose.x, -(z - pose.z));
/** Marks within the strip: [{id, kind, text, at}] with at in 0..1 across the strip. yaw 0 looks north; turning left (yaw > 0) turns toward west. */
export function compassMarks(pose, landmarks = [], span = SPAN) {
  const half = (span / 2) * (Math.PI / 180), out = [];
  const add = (id, kind, text, x, z) => {
    const rel = wrap(bearing(pose, x, z) + pose.yaw); // 0 = straight ahead
    if (Math.abs(rel) <= half) out.push({ id, kind, text, at: 0.5 + rel / (2 * half) });
  };
  const R = 1e6; // a far point in each cardinal direction
  add("N", "card", "N", pose.x, pose.z - R); add("E", "card", "E", pose.x + R, pose.z);
  add("S", "card", "S", pose.x, pose.z + R); add("W", "card", "W", pose.x - R, pose.z);
  add("town", "town", "Town", ORIGIN[0], ORIGIN[1]);
  for (const l of landmarks) add(l.id, "found", "•", l.x, l.z);
  return out;
}

export function createCompass({ doc, ui } = {}) {
  let el = null, shown = false, marks = [];
  if (doc) {
    if (!doc.getElementById(STYLE_ID)) { const st = doc.createElement("style"); st.id = STYLE_ID; st.textContent = CSS; doc.head.appendChild(st); }
    el = doc.createElement("div");
    el.id = "compass";
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    if (ui && ui.mount) ui.mount("compass", el, { z: COMPASS_Z }); else doc.body.appendChild(el);
  }
  function update(pose, { far = false, marks: m = compassMarks(pose) } = {}) {
    marks = far ? m : [];
    if (far === shown && !far) return;
    shown = far;
    if (!el) return;
    el.hidden = !far;
    if (!far) return;
    el.textContent = "";
    const mid = doc.createElement("span");
    mid.className = "cp-mid";
    el.appendChild(mid);
    for (const k of marks) {
      const s = doc.createElement("span");
      s.className = `cp-mark cp-${k.kind}`;
      s.dataset.mark = k.id;
      s.style.left = `${(k.at * 100).toFixed(1)}%`;
      s.textContent = k.text;
      el.appendChild(s);
    }
  }
  return { update, el, state: () => ({ shown, marks: marks.map((k) => k.id) }) };
}
