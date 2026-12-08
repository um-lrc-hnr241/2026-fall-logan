// js/store.js: the only door to localStorage / sessionStorage (master conv. 18).
// Corrupt JSON, blocked storage, quota errors and wrong shapes never throw: callers get the fallback.
// `raw` keys hold a plain string (not JSON) because js/perf/gate.js reads them without a JSON parser.
export const LOCAL_KEYS = Object.freeze({
  visited: { key: "logan3d.visited" },
  found: { key: "logan3d.found" }, // landmark ids found beyond town (never counted as places visited)
  loop: { key: "logan3d.loop" },
  music: { key: "logan3d.music" },
  controls: { key: "logan3d.controls" },
  quality: { key: "logan3d.quality", raw: true }, // auto|low|medium|high
  mode: { key: "logan3d.mode", raw: true }, // "archive" = always route to the archive
});
export const SESSION_KEYS = Object.freeze({
  "music.pos": { key: "logan3d.music.pos" },
  "music.playing": { key: "logan3d.music.playing" },
  "music.ts": { key: "logan3d.music.ts" },
  session: { key: "logan3d.session" },
  pos: { key: "logan3d.pos" }, // last WALK pose {x,z,yaw}: Back to the town from the archive resumes there (js/resume.js)
});

export function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) };
}

// Memory of the visit (visited, found, loop, session count, conversations) lives only for the page's lifetime: every
// load treats the visitor as new. These keys are never written to storage and old values are removed at startup.
export const MEMORY_ONLY_KEYS = Object.freeze(["logan3d.visited", "logan3d.found", "logan3d.loop", "logan3d.session", "logan3d.talk", "logan3d.talk.session"]);

/** Removes values left by earlier versions. Never throws. */
export function clearLegacyMemory(...storages) {
  for (const st of storages) for (const k of MEMORY_ONLY_KEYS) { try { st && st.removeItem(k); } catch { /* ignore */ } }
}

/** Storage that keeps MEMORY_ONLY_KEYS in a Map and passes every other key to `real`. */
export function memoryRouted(real) {
  const mem = memoryStorage();
  const pick = (k) => (MEMORY_ONLY_KEYS.includes(k) ? mem : real);
  return { getItem: (k) => pick(k).getItem(k), setItem: (k, v) => pick(k).setItem(k, v), removeItem: (k) => pick(k).removeItem(k) };
}

function safeStorage(getter) {
  try {
    const s = getter();
    if (!s) return memoryStorage();
    const probe = "logan3d.__probe";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return memoryStorage();
  }
}

function area(storage, keys) {
  const spec = (name) => {
    const s = keys[name];
    if (!s) throw new TypeError(`store: unknown key "${name}"`);
    return s;
  };
  return {
    /** Parsed value, or `fallback` when missing, corrupt or unreadable. */
    get(name, fallback = null) {
      const s = spec(name);
      let text;
      try { text = storage.getItem(s.key); } catch { return fallback; }
      if (text === null || text === undefined) return fallback;
      if (s.raw) return text;
      try { return JSON.parse(text); } catch { return fallback; }
    },
    /** Returns true if stored. */
    set(name, value) {
      const s = spec(name);
      try { storage.setItem(s.key, s.raw ? String(value) : JSON.stringify(value)); return true; } catch { return false; }
    },
    remove(name) {
      const s = spec(name);
      try { storage.removeItem(s.key); } catch { /* ignore */ }
    },
  };
}

export function createStore({ local, session } = {}) {
  const ls = local || safeStorage(() => globalThis.localStorage);
  const ss = session || safeStorage(() => globalThis.sessionStorage);
  clearLegacyMemory(ls, ss);
  const store = { ...area(memoryRouted(ls), LOCAL_KEYS), session: area(memoryRouted(ss), SESSION_KEYS) };
  /** Visited place ids: always an array of unique strings, whatever is stored. */
  store.visited = () => {
    const v = store.get("visited", []);
    return Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string"))] : [];
  };
  store.addVisited = (id) => {
    const list = store.visited();
    if (!list.includes(id)) { list.push(id); store.set("visited", list); }
    return list;
  };
  /** Found landmark ids: always an array of unique strings. */
  store.found = () => {
    const v = store.get("found", []);
    return Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string"))] : [];
  };
  /** True only the first time `id` is added (written once). */
  store.addFound = (id) => {
    const list = store.found();
    if (list.includes(id)) return false;
    list.push(id);
    return store.set("found", list);
  };
  return store;
}
