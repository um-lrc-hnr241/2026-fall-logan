// js/controls/pointer.js (WP6): canvas-scoped pointer + wheel input (master conv. 15, 3.2).
//  - Point mode (default, no pointer lock): press and move > 4 px = drag-look (0.25 deg/px); release without
//    moving = click -> onClick({x,y,event}) (WP7 attaches click-to-walk there).
//  - Two-finger wheel on the canvas: deltaY walks (down = forward), deltaX turns. ctrlKey wheel (pinch) ignored.
//  - Look mode (L): requestPointerLock + movementX/Y. Refusal or loss of the lock falls back to point mode.
// Listeners are attached to the canvas only and act only while `ctx.active()` (WALK, not paused).
export const DRAG_THRESHOLD = 4; // px
export const DRAG_DEG_PER_PX = 0.25;
export const LOCK_DEG_PER_PX = 0.12; // times lookSpeed (1..3)
const DEG = Math.PI / 180;

/**
 * ctx = { canvas, doc, active():bool, look(dyaw,dpitch), wheel(forward_mps_impulse, dyaw), lookSpeed():number,
 *         onClick(fn-list), onLockLost(), cancelWalk() }
 */
export function createPointer(ctx) {
  const { canvas, doc } = ctx;
  let drag = null; // {id, x0, y0, lx, ly, moved}
  let lockWanted = false;
  const has = canvas && typeof canvas.addEventListener === "function";
  const clickFns = new Set();

  const pointer = {
    get dragging() { return !!(drag && drag.moved); },
    get locked() { return lockWanted; },
    onClick(fn) { clickFns.add(fn); return () => clickFns.delete(fn); },
    cancelDrag() { drag = null; if (has && canvas.style) canvas.style.cursor = ""; },

    // -- handlers (public so unit tests can drive them without a DOM)
    pointerDown(e) {
      if (!ctx.active() || lockWanted) return;
      if (e.button !== undefined && e.button !== 0) return;
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
      if (has && canvas.setPointerCapture && e.pointerId !== undefined) { try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
    },
    pointerMove(e) {
      if (!ctx.active()) return;
      if (lockWanted) {
        const k = LOCK_DEG_PER_PX * DEG * ctx.lookSpeed();
        ctx.look(-(e.movementX || 0) * k, -(e.movementY || 0) * k);
        return;
      }
      if (!drag || (drag.id !== undefined && e.pointerId !== undefined && drag.id !== e.pointerId)) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) <= DRAG_THRESHOLD) return;
      if (!drag.moved) { drag.moved = true; if (canvas.style) canvas.style.cursor = "grabbing"; }
      ctx.look(-(e.clientX - drag.lx) * DRAG_DEG_PER_PX * DEG, -(e.clientY - drag.ly) * DRAG_DEG_PER_PX * DEG);
      drag.lx = e.clientX; drag.ly = e.clientY;
    },
    pointerUp(e) {
      const d = drag;
      pointer.cancelDrag();
      if (!d || !ctx.active()) return;
      if (!d.moved && (e.type === undefined || e.type === "pointerup")) {
        for (const fn of [...clickFns]) fn({ x: e.clientX, y: e.clientY, event: e });
      }
    },
    wheel(e) {
      if (e.ctrlKey) { return false; } // pinch: ignored (and left to the browser)
      if (!ctx.active()) return false;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? (globalThis.innerHeight || 800) : 1;
      const dy = (e.deltaY || 0) * unit, dx = (e.deltaX || 0) * unit;
      if (e.preventDefault) e.preventDefault();
      if (!dx && !dy) return true;
      ctx.cancelWalk();
      ctx.wheel(dy, -dx * 0.004); // dx>0 (fingers swipe left) = turn right = yaw decreases
      return true;
    },

    // -- look mode
    /** Resolves true when the lock was granted, false (and falls back to point mode) otherwise. */
    async enterLook() {
      if (lockWanted) return true;
      pointer.cancelDrag();
      if (!has || typeof canvas.requestPointerLock !== "function") { ctx.onLockLost(); return false; }
      lockWanted = true;
      try {
        await canvas.requestPointerLock();
        if (!doc || doc.pointerLockElement !== canvas) throw new Error("lock refused");
        return true;
      } catch {
        lockWanted = false;
        ctx.onLockLost();
        return false;
      }
    },
    exitLook() {
      const was = lockWanted;
      lockWanted = false;
      if (doc && doc.pointerLockElement === canvas && typeof doc.exitPointerLock === "function") doc.exitPointerLock();
      return was;
    },
    lockChanged() {
      if (lockWanted && doc && doc.pointerLockElement !== canvas) { lockWanted = false; ctx.onLockLost(); }
    },
    destroy() {
      if (!has) return;
      for (const [n, f] of listeners) canvas.removeEventListener(n, f);
      if (doc) { doc.removeEventListener("pointerlockchange", onLockChange); doc.removeEventListener("pointerlockerror", onLockChange); }
    },
  };

  const listeners = [];
  const onLockChange = () => pointer.lockChanged();
  if (has) {
    const add = (n, f, o) => { canvas.addEventListener(n, f, o); listeners.push([n, f]); };
    add("pointerdown", (e) => pointer.pointerDown(e));
    add("pointermove", (e) => pointer.pointerMove(e));
    add("pointerup", (e) => pointer.pointerUp(e));
    add("pointercancel", () => pointer.cancelDrag());
    add("wheel", (e) => pointer.wheel(e), { passive: false });
    if (canvas.style) canvas.style.touchAction = "none";
    if (doc && typeof doc.addEventListener === "function") {
      doc.addEventListener("pointerlockchange", onLockChange);
      doc.addEventListener("pointerlockerror", onLockChange);
    }
  }
  return pointer;
}
