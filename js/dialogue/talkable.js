// js/dialogue/talkable.js (P3-06): picking a figure to talk to. Pure (no DOM, no three).
// A talkable is {id, name, char, x, z} read live from crowd.talkables(), so the prompt follows a walking figure.
// Same hysteresis and view cone as places: start inside TALK_RADIUS (3.5 m) and CONE_DEG, keep out to TALK_KEEP (4.5 m).
// Against a place the shared picker (pick.js) lets the place win only inside its TIE_M (0.5 m) margin.
import { radialProvider, TALK_RADIUS, TALK_KEEP } from "../interact/pick.js";

export { TALK_RADIUS, TALK_KEEP };
export const STOP_SHORT = 1.6; // m: a click on a far figure walks to this distance from it, then opens

export const keyTalk = (name) => `E · Talk to ${name}`;

/** Prompt model for a talkable. No sub line (show characters are never described in the prompt). */
export function talkModel(t) {
  const action = keyTalk(t.name);
  return { id: t.id, kind: "talk", coming: false, key: "E", action, label: t.name, sub: null, text: action };
}

/** The prompt provider: items() = live talkables. activate(item) runs on E. */
export function talkProvider(items, activate) {
  const p = radialProvider({ kind: "talk", items, model: talkModel });
  p.activate = activate;
  return p;
}

/** Best talkable for pose {x,z,yaw}; `current` = the id already picked (kept out to TALK_KEEP). Returns {id, ref, dist, angle, score} or null. */
export function pickTalkable(figures, pose, current = null) {
  return radialProvider({ kind: "talk", items: () => figures, model: talkModel }).pick(pose, current);
}

/** Where a click on a figure at (fx,fz) sends a player standing at (px,pz): null when already close enough, else a stop point facing it. */
export function approachFor(pose, fig, stop = STOP_SHORT) {
  const dx = fig.x - pose.x, dz = fig.z - pose.z, d = Math.hypot(dx, dz);
  if (d <= TALK_RADIUS) return null;
  const k = (d - stop) / d;
  return { x: pose.x + dx * k, z: pose.z + dz * k, yaw: Math.atan2(-dx, -dz) };
}

/** Yaw that looks from (px,pz) at (fx,fz) (yaw 0 looks -z). */
export const yawToward = (px, pz, fx, fz) => Math.atan2(-(fx - px), -(fz - pz));
