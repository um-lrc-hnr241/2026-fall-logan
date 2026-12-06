// js/interact/visited.js (WP8): visited places and the loop counter (master conv. 17, 18).
//   localStorage logan3d.visited = array of place ids (a place counts when its reader opens),
//   localStorage logan3d.loop = integer >= 1, sessionStorage logan3d.session = "1" once this browser session has been counted.
// All storage goes through js/store.js, so blocked or corrupt storage never throws; wrong shapes fall back.
// Events (window CustomEvents): logan:visited {id} when an id is newly added, logan:loop {n} when the session loop starts.

function emit(win, name, detail) {
  try {
    if (win && typeof win.dispatchEvent === "function" && typeof CustomEvent === "function") win.dispatchEvent(new CustomEvent(name, { detail }));
  } catch { /* an event listener must never break storage */ }
}

export function createVisited(store, win = globalThis.window) {
  const readLoop = () => {
    const n = store.get("loop", null);
    return Number.isInteger(n) && n >= 1 ? n : null;
  };
  return {
    get: () => store.visited(),
    has: (id) => store.visited().includes(id),
    /** Adds `id`; returns true when it was new (and fires logan:visited). */
    mark(id) {
      if (typeof id !== "string" || !id) return false;
      const had = store.visited().includes(id);
      if (had) return false;
      store.addVisited(id);
      emit(win, "logan:visited", { id });
      return true;
    },
    reset() { store.remove("visited"); },
    /** Current loop number (1 when nothing valid is stored). */
    loop: () => readLoop() ?? 1,
    /**
     * Once per browser session: the first call of a session stores the loop (1 on the very first visit, else +1) and
     * sets the session flag; later calls, including reloads in the same session, leave it alone. Returns the loop.
     */
    startSessionLoop() {
      const prev = readLoop();
      if (store.session.get("session", null)) return prev ?? 1;
      store.session.set("session", "1");
      const n = prev === null ? 1 : prev + 1;
      store.set("loop", n);
      emit(win, "logan:loop", { n });
      return n;
    },
  };
}
