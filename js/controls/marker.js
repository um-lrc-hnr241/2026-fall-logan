// js/controls/marker.js (WP7): the click target ring (pale gold, night friendly, fades) and the fade overlay used by
// the reduced-motion fade-teleport. State objects are pure (node-testable); the three.js / DOM bindings are thin.
import * as THREE from "three";

export const MARKER_COLOR = 0xf0d9a0; // pale gold
export const MARKER_FADE_SECONDS = 0.7;
export const SHAKE_SECONDS = 0.3;

/** Pure state: show(x,z) at a click, arrive() / cancel() start the fade, shake() for a blocked walk, update(dt). */
export function createMarkerState() {
  const s = {
    visible: false, x: 0, z: 0, y: 0, alpha: 0, scale: 1, offsetX: 0,
    phase: "hidden", // hidden | active | fading
    t: 0, shakeT: 0,
    groundHeight: null, // (x,z) -> y; set by the owner once terrain relief exists (flat = null)
    show(x, z) { s.x = x; s.z = z; s.y = s.groundHeight ? s.groundHeight(x, z) : 0; s.phase = "active"; s.visible = true; s.alpha = 1; s.t = 0; s.shakeT = 0; s.offsetX = 0; },
    arrive() { if (s.phase === "active") { s.phase = "fading"; s.t = 0; } },
    cancel() { s.arrive(); },
    shake() { if (s.phase !== "hidden") s.shakeT = SHAKE_SECONDS; },
    hide() { s.phase = "hidden"; s.visible = false; s.alpha = 0; },
    update(dt) {
      if (s.phase === "hidden") return;
      s.t += dt;
      if (s.phase === "active") { s.alpha = 1; s.scale = 1 + 0.12 * Math.sin(s.t * 5); }
      else {
        s.alpha = Math.max(0, 1 - s.t / MARKER_FADE_SECONDS);
        s.scale = 1 + 0.5 * Math.min(1, s.t / MARKER_FADE_SECONDS);
        if (s.alpha <= 0) s.hide();
      }
      if (s.shakeT > 0) { s.shakeT = Math.max(0, s.shakeT - dt); s.offsetX = Math.sin(s.shakeT * 60) * 0.15 * (s.shakeT / SHAKE_SECONDS); }
      else s.offsetX = 0;
    },
  };
  return s;
}

/** Ring mesh on the ground. update(dt, camera?) keeps it readable at distance (grows with camera distance). */
export function createMarker(scene, T = THREE) {
  const state = createMarkerState();
  const geo = new T.RingGeometry(0.34, 0.55, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new T.MeshBasicMaterial({ color: MARKER_COLOR, transparent: true, opacity: 0, depthWrite: false, fog: false, side: T.DoubleSide });
  const ring = new T.Mesh(geo, mat);
  const dotGeo = new T.CircleGeometry(0.34, 32);
  dotGeo.rotateX(-Math.PI / 2);
  const dotMat = new T.MeshBasicMaterial({ color: MARKER_COLOR, transparent: true, opacity: 0, depthWrite: false, fog: false, side: T.DoubleSide });
  ring.add(new T.Mesh(dotGeo, dotMat)); // faint filled centre so the spot reads at a grazing angle
  ring.name = "click-marker";
  ring.visible = false;
  ring.renderOrder = 5;
  scene.add(ring);
  const sync = (camera) => {
    ring.visible = state.visible;
    if (!state.visible) return;
    const far = camera && camera.position ? Math.max(1, Math.hypot(camera.position.x - state.x, camera.position.z - state.z) / 10) : 1;
    ring.position.set(state.x + state.offsetX, 0.07 + state.y, state.z);
    ring.scale.setScalar(state.scale * far);
    mat.opacity = 0.95 * state.alpha;
    dotMat.opacity = 0.3 * state.alpha;
  };
  return {
    state,
    ring,
    show(x, z) { state.show(x, z); sync(); },
    arrive() { state.arrive(); },
    cancel() { state.cancel(); },
    shake() { state.shake(); },
    update(dt, camera) { state.update(dt); sync(camera); },
    dispose() { scene.remove(ring); geo.dispose(); mat.dispose(); dotGeo.dispose(); dotMat.dispose(); },
  };
}

/** Full-screen black overlay for the fade-teleport; set(alpha 0..1). Null doc -> no-op object. */
export function createFadeOverlay(doc) {
  if (!doc || typeof doc.createElement !== "function" || !doc.body) return { set() {}, el: null };
  const el = doc.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:40;";
  doc.body.appendChild(el);
  return { el, set(a) { el.style.opacity = String(a); } };
}
