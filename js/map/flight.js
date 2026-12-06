// js/map/flight.js (WP12b): the camera move between first person and the diorama (M, Back, Walk there).
// p2-01 rule: the FLY_UP camera move lasts at most 0.9 s, ease-in-out; reduced motion = no camera move, a fade only.
// The mode machine's own day/night rig fade (mode.js RIG_FADE_SECONDS, 0.5 s) runs inside that 0.9 s: going up, MAP
// is requested at FLY_UP_SECONDS - RIG_FADE_SECONDS so the fade ends together with the move; going down the fade
// starts with FLY_UP and the move continues to the eye. Pure (three.js math only), driven by update(dt).
import * as THREE from "three";
import { RIG_FADE_SECONDS } from "../mode.js";

export const FLY_UP_SECONDS = 0.9;
export const REDUCED_FADE_SECONDS = 0.2; // reduced motion: no camera move; the cut sits under the mode fade
/** Going up: when MAP is requested, so the rig fade (RIG_FADE_SECONDS) finishes with the camera move. */
export const MAP_AT_SECONDS = Math.max(0, FLY_UP_SECONDS - RIG_FADE_SECONDS);

export const easeInOut = (t) => {
  const k = Math.min(1, Math.max(0, t));
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};

/** Camera state {pos, quat, fov} for a first-person pose {x,z,yaw,pitch}. eyeHeight is the camera height above y = 0 (controls.cameraY(), which includes a jump or a deck). */
export function eyeCam(pose, eyeHeight, fov) {
  const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.pitch || 0, pose.yaw || 0, 0, "YXZ"));
  return { pos: new THREE.Vector3(pose.x, eyeHeight, pose.z), quat, fov };
}

/** Camera state of a live camera (a copy). */
export function camState(camera) {
  return { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov };
}

/**
 * A flight from `from` to `to` (camera states) over `dur` seconds. `to` may be a function returning a state (the
 * diorama camera can refit while flying). advance(dt) returns true while still flying; apply(camera) writes the pose.
 */
export function createFlight(from, to, dur = FLY_UP_SECONDS) {
  const d = Math.min(FLY_UP_SECONDS, Math.max(0.001, dur));
  const f = {
    t: 0, dur: d,
    get k() { return easeInOut(f.t / d); },
    get done() { return f.t >= d - 1e-6; }, // 9 x 0.1 s steps sum to 0.8999...
    advance(dt) { f.t = Math.min(d, f.t + Math.max(0, dt || 0)); return !f.done; },
    apply(camera) {
      const end = typeof to === "function" ? to() : to;
      const k = f.k;
      camera.position.lerpVectors(from.pos, end.pos, k);
      camera.quaternion.slerpQuaternions(from.quat, end.quat, k);
      const fov = from.fov + (end.fov - from.fov) * k;
      if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    },
  };
  return f;
}
