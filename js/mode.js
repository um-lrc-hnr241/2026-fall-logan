// js/mode.js (WP12a): the mode machine of master 3.2.
//   LANDING->FLY_IN->WALK; WALK<->FLY_UP<->MAP; WALK->READER; MAP->READER; READER->its returnMode.
//   P3-02: WALK<->TALK and WALK<->RIDE only (both night rig). setDayOverride("day"|null) = the N key's session day rig; it
//   lives here so a MAP or READER round trip cannot reset it.
// request(name, args) runs one atomic transition: cancel pending walks/opens, mode:exit, set mode, every handle's
// onMode(next, prev, args), mode:enter, focus rule. Illegal moves return false and change nothing.
// Time: update(dt) is called by the main loop (and by __logan.step in tests); there are no timers in here.
// FLY_IN is (for now) a short fade: the landing overview fades to black, the rig switches day -> night and the camera
// becomes first person, then it fades back in and the mode continues to WALK by itself (real flights are WP12b).
export const MODES = Object.freeze(["LANDING", "FLY_IN", "WALK", "FLY_UP", "MAP", "READER", "TALK", "RIDE"]);
export const ALLOWED = Object.freeze({
  LANDING: ["FLY_IN"],
  FLY_IN: ["WALK"],
  WALK: ["FLY_UP", "READER", "TALK", "RIDE"],
  FLY_UP: ["WALK", "MAP"],
  MAP: ["FLY_UP", "READER"],
  READER: [], // only its returnMode (WALK or MAP), checked in request()
  TALK: ["WALK"],
  RIDE: ["WALK"],
});
export const HANDLES = ["world", "controls", "interact", "map", "sound", "entry", "hud"];
export const FLY_IN_SECONDS = 0.7; // first half fades out, rig switches at the middle, second half fades in
export const RIG_FADE_SECONDS = 0.35;
/** Landing look (night rig, relaxed warm fog) for LANDING, day rig for MAP, night everywhere else (conv. 30). */
export const rigFor = (mode, override = null) => (mode === "LANDING" ? "landing" : mode === "MAP" ? "day" : override === "day" ? "day" : "night");

function createFadeEl(doc) {
  if (!doc || typeof doc.createElement !== "function" || !doc.body) return null;
  const el = doc.createElement("div");
  el.id = "mode-fade";
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "position:fixed;inset:0;background:#05070f;opacity:0;pointer-events:none;z-index:55";
  doc.body.appendChild(el);
  return el;
}

export function createMode(app, env = {}) {
  const doc = env.doc !== undefined ? env.doc : (typeof document !== "undefined" ? document : null);
  let current = "LANDING";
  let returnMode = null;
  let fly = null; // {t, dur, switched, rigTo} while FLY_IN or a rig fade is running
  let fadeEl = null;
  let alpha = 0;
  let dayOverride = null; // session only: "day" | null

  const setAlpha = (a) => {
    alpha = a;
    if (!fadeEl) fadeEl = createFadeEl(doc);
    if (fadeEl) fadeEl.style.opacity = String(a);
  };
  const setRig = (name) => { if (app.world && typeof app.world.setRig === "function") app.world.setRig(name); };
  const focusFor = (name) => {
    if (!doc) return;
    if (name === "WALK") {
      const c = app.three && app.three.canvas;
      if (c && typeof c.focus === "function") { if (c.tabIndex < 0 || c.getAttribute("tabindex") === null) c.setAttribute("tabindex", "-1"); c.focus({ preventScroll: true }); }
    }
    // LANDING: none. MAP: the map heading (WP11/12b). READER: the reader focuses its iframe itself.
  };

  const mode = {
    get current() { return current; },
    get returnMode() { return returnMode; },
    get fading() { return alpha; },
    /** True while the camera should show the landing overview (LANDING, the first half of FLY_IN, MAP until WP12b). */
    overview() { return current === "LANDING" || current === "MAP" || current === "FLY_UP" || (current === "FLY_IN" && !!fly && !fly.switched); },
    get dayOverride() { return dayOverride; },
    setDayOverride(v) {
      dayOverride = v === "day" ? "day" : null;
      if (!fly) setRig(rigFor(current, dayOverride));
      return dayOverride;
    },
    /** Sets the opening rig (day for LANDING). Called once after the handles exist. */
    init() { setRig(rigFor(current, dayOverride)); },
    /** Returns false for illegal moves, true when the transition ran. args: {returnMode} when entering READER. */
    request(name, args = {}) {
      if (!MODES.includes(name)) return false;
      const legal = current === "READER" ? name === returnMode : ALLOWED[current].includes(name);
      if (!legal) return false;
      if (name === "READER") returnMode = current;
      const prev = current;
      // (1) cancel pending work: walks, their pending opens, and a running fade/flight
      if (app.controls && typeof app.controls.cancelWalk === "function") app.controls.cancelWalk();
      const finishedFly = fly;
      fly = null;
      // (2) mode:exit
      if (app.bus) app.bus.emit("mode:exit", { mode: prev, next: name });
      // (3) set mode, call every onMode
      current = name;
      if (name !== "READER") returnMode = null;
      // rig: a flight that is cut short still lands on the right rig; MAP and LANDING are day, the rest night
      const wantRig = rigFor(name, dayOverride);
      if (name === "FLY_IN") fly = { t: 0, dur: FLY_IN_SECONDS, switched: false, rigTo: wantRig };
      else if (prev !== "READER" && name !== "READER" && (finishedFly || rigFor(prev, dayOverride) !== wantRig)) {
        if (doc && !finishedFly) fly = { t: 0, dur: RIG_FADE_SECONDS, switched: false, rigTo: wantRig, rigOnly: true };
        else { setRig(wantRig); setAlpha(0); }
      }
      for (const h of HANDLES) {
        const handle = app[h];
        if (handle && typeof handle.onMode === "function") handle.onMode(name, prev, args);
      }
      // (4) mode:enter
      if (app.bus) {
        app.bus.emit("mode:enter", { mode: name, prev });
        if (name === "WALK" && prev === "FLY_IN") {
          const p = app.controls && app.controls.pose ? app.controls.pose() : {};
          app.bus.emit("walk:start", { id: null, x: p.x, z: p.z, entry: true });
        }
      }
      // (5) focus rule
      if (prev !== "READER") focusFor(name);
      return true;
    },
    /** Advances the FLY_IN fade and rig fades. dt in seconds. */
    update(dt) {
      if (!fly) return;
      fly.t += Math.max(0, dt || 0);
      const k = Math.min(1, fly.t / fly.dur);
      setAlpha(k < 0.5 ? k * 2 : (1 - k) * 2);
      if (k >= 0.5 && !fly.switched) { fly.switched = true; setRig(fly.rigTo); }
      if (k >= 1) {
        const done = fly;
        fly = null;
        setAlpha(0);
        if (!done.rigOnly && current === "FLY_IN") mode.request("WALK");
      }
    },
  };
  return mode;
}
