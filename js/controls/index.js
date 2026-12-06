// js/controls/index.js: pinned entry (master 3.2): app.controls = initControls(app).
// WP6 implementation lives in controller.js; WP7 adds path.js / marker.js on top of walkTo and onClick.
export { initControls, EYE_HEIGHT, WALK_SPEED, RUN_SPEED, AUTO_SPEED } from "./controller.js";

/**
 * app.cameraRig (P3-01 seam): one place that can take the camera from the first-person pose.
 *   setOverride(fn | null): fn() -> {x, y, z, yaw, pitch} each frame; install it AFTER entering the mode that owns it.
 *   frame() -> that object or null (main.js applyCamera calls it every frame).
 * The override is cleared on every exit path: setOverride(null), fn returning a falsy value or throwing, the mode it was
 * installed in being left (mode:exit, including a forced change) and a mode that differs when frame() runs.
 */
export function createCameraRig(app) {
  let fn = null;
  let at = null; // mode.current when installed
  const clear = () => { fn = null; at = null; };
  const rig = {
    setOverride(f) { fn = typeof f === "function" ? f : null; at = fn && app.mode ? app.mode.current : null; },
    clear,
    get active() { return !!fn; },
    frame() {
      if (!fn) return null;
      if (at !== null && app.mode && app.mode.current !== at) { clear(); return null; }
      let r = null;
      try { r = fn(); } catch (err) { console.error("cameraRig override threw", err); }
      if (!r) { clear(); return null; }
      return r;
    },
  };
  if (app.bus) app.bus.on("mode:exit", (e) => { if (fn && at !== null && e && e.mode === at) clear(); });
  return rig;
}
