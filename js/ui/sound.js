// js/ui/sound.js (WP10). Pinned signature (master 3.2): app.sound = initSound(app)
// Music policy (master conv. 14): top page only; starts on the first eligible gesture (a click or key that is not
// Skip, the dock or inside the reader); the mp3 is fetched only then, never on the critical path; loops; mute is
// remembered (local logan3d.music); position/playing live in sessionStorage (logan3d.music.pos / .playing) so the
// archive pages can resume. Only the ?embed=1 reader never plays (a merely framed page, e.g. the gallery, plays after its own first gesture). ?test=1 swaps in a stub audio engine (no mp3, no sound).
// Design is the old fx.js one that survived real browsers: decoded buffer, looped source with an offset, master gain
// ramp, ctx.resume() on gesture, position saved on pagehide, a failed fetch leaves loading=null so a later gesture retries.
import { mountDock } from "./sound-dock.js";

export const MUSIC_URL = "assets/audio/main-title.mp3";
export const VOLUME = 0.55;
export const RAMP_S = 1.2;
const IGNORE_SELECTOR = ".sound-dock, [data-skip], [data-reader]";
const NON_AUDIBLE_KEYS = new Set(["Tab", "Escape", "Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "ContextMenu"]);

/** Should this event start the music? Skip link, dock, reader, Tab/Esc/modifier-only keys and shortcuts do not. */
export function isEligibleGesture(e) {
  if (!e || !e.type) return false;
  if (e.type === "keydown") {
    if (NON_AUDIBLE_KEYS.has(e.key) || e.metaKey || e.ctrlKey || e.altKey) return false;
  } else if (e.type === "pointerdown" || e.type === "pointerup" || e.type === "click") {
    if (e.button > 0) return false; // only the primary button
  } else return false;
  const t = e.target;
  if (t && typeof t.closest === "function" && t.closest(IGNORE_SELECTOR)) return false;
  return true;
}

/** Stub audio engine for ?test=1: same surface as the bits of AudioContext used here, a wall-clock position, no sound. */
export function createStubAudio({ now = () => performance.now(), duration = 98 } = {}) {
  return class StubAudioContext {
    constructor() {
      this.state = "suspended";
      this.destination = {};
      this.onstatechange = null;
      this._acc = 0;
      this._since = null;
      this.stub = true;
      this.duration = duration;
    }
    get currentTime() { return this._acc + (this._since === null ? 0 : (now() - this._since) / 1000); }
    _set(s) {
      if (this.state === s) return;
      if (s === "running") this._since = now();
      else if (this._since !== null) { this._acc += (now() - this._since) / 1000; this._since = null; }
      this.state = s;
      if (typeof this.onstatechange === "function") this.onstatechange();
    }
    resume() { this._set("running"); return Promise.resolve(); }
    suspend() { this._set("suspended"); return Promise.resolve(); }
    createGain() {
      const p = { value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} };
      return { gain: p, connect() {}, disconnect() {} };
    }
    createBufferSource() { return { buffer: null, loop: false, connect() {}, disconnect() {}, start() {}, stop() {} }; }
    decodeAudioData(_data, ok) { const b = { duration: this.duration }; if (ok) ok(b); return Promise.resolve(b); }
  };
}

const stubFetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) });

/**
 * The engine. Injected for tests: store (createStore shape), win (EventTarget), doc (optional, for visibilitychange),
 * AudioCtor, fetchFn, url, embed (inert), setIntervalFn/clearIntervalFn.
 */
export function createSound({
  store, win, doc = null, AudioCtor, fetchFn, url = MUSIC_URL, embed = false, stub = false,
  setIntervalFn = (f, ms) => setInterval(f, ms), clearIntervalFn = (h) => clearInterval(h),
}) {
  let ctx = null, master = null, buffer = null, source = null, startedAt = 0, loading = null;
  let gestured = false, hiddenSuspend = false, timer = null, disposed = false;
  let muted = store.get("music", null) === "off";
  const listeners = new Set();
  const inert = embed || !AudioCtor;
  const emit = () => { for (const fn of [...listeners]) { try { fn(api.status()); } catch (err) { console.error("sound listener threw", err); } } };

  const wasPlaying = store.session.get("music.playing", 0) === 1 || store.session.get("music.playing", 0) === "1";
  let bonus = wasPlaying; // the elapsed-time top-up applies to the first start after the load only
  const savedPos = () => {
    let v = Number(store.session.get("music.pos", 0)); v = Number.isFinite(v) && v >= 0 ? v : 0;
    const t = Number(store.session.get("music.ts", 0));
    // the track kept going while the page loaded: add the time since the last save (capped)
    if (bonus && t > 0) v += Math.min(30, Math.max(0, (Date.now() - t) / 1000));
    return v;
  };
  const position = () => (ctx && source && buffer ? (ctx.currentTime - startedAt) % buffer.duration : savedPos());
  const isPlaying = () => !!(ctx && source && ctx.state === "running");
  const savePos = () => { if (source || buffer) { store.session.set("music.pos", Math.round(position() * 100) / 100); store.session.set("music.ts", Date.now()); } };

  function setup() {
    if (ctx || inert) return;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    ctx.onstatechange = emit;
  }

  function startSource() {
    if (muted || source || !buffer || !ctx || disposed) return;
    const off = savedPos() % buffer.duration;
    bonus = false;
    const t = ctx.currentTime;
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(master);
    startedAt = t - off;
    source.start(0, off);
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(0, t);
    master.gain.linearRampToValueAtTime(VOLUME, t + RAMP_S);
    store.session.set("music.playing", 1);
    if (!timer) timer = setIntervalFn(savePos, 2000);
    emit();
  }

  function prepare() {
    if (muted || inert || disposed) return;
    setup();
    if (buffer) { startSource(); return; }
    if (loading) return;
    loading = fetchFn(url)
      .then((r) => { if (!r.ok) throw new Error("music " + r.status); return r.arrayBuffer(); })
      .then((d) => new Promise((res, rej) => { const p = ctx.decodeAudioData(d, res, rej); if (p && p.catch) p.catch(rej); }))
      .then((b) => { buffer = b; startSource(); emit(); })
      .catch(() => { loading = null; });
  }

  /** Called from a user gesture: make sure the music is loading/playing and the context is running. */
  function unlock() {
    if (muted || inert || disposed) return;
    gestured = true;
    prepare();
    if (ctx && ctx.state !== "running") {
      const p = ctx.resume();
      if (p && p.then) p.then(emit, () => {});
    }
  }

  function stopMusic() {
    if (source) {
      savePos();
      try { source.stop(); } catch { /* already stopped */ }
      try { source.disconnect(); } catch { /* ignore */ }
      source = null;
    }
    if (timer) { clearIntervalFn(timer); timer = null; }
    store.session.remove("music.playing");
    if (ctx && ctx.state === "running") ctx.suspend();
  }

  const onGesture = (e) => { if (isEligibleGesture(e) && !isPlaying()) unlock(); };
  const onPageHide = () => savePos();
  const onVisibility = () => {
    if (!doc || !ctx || !source) return;
    if (doc.visibilityState === "hidden") {
      savePos();
      if (ctx.state === "running") { hiddenSuspend = true; ctx.suspend(); }
    } else if (hiddenSuspend) {
      hiddenSuspend = false;
      if (!muted) ctx.resume();
    }
  };
  const EVENTS = ["pointerdown", "pointerup", "keydown", "click"];
  if (!inert) {
    for (const ev of EVENTS) win.addEventListener(ev, onGesture, { capture: true, passive: true });
    win.addEventListener("pagehide", onPageHide);
    if (doc) doc.addEventListener("visibilitychange", onVisibility);
  }

  // Coming back from an archive page while the music was playing: load it and try to resume at once; if the browser
  // blocks it, the context stays suspended at the right place and the first eligible gesture resumes it.
  if (!inert && wasPlaying && !muted) {
    prepare();
    if (ctx) { const p = ctx.resume(); if (p && p.then) p.then(emit, () => {}); }
  }

  const api = {
    /** Pinned shape (master 3.2 stub): {playing, muted, loaded, position}; extras are read-only diagnostics. */
    status: () => ({
      playing: isPlaying(), muted, loaded: !!buffer, position: Math.round(position() * 100) / 100,
      state: ctx ? ctx.state : "none", gestured, stub,
    }),
    isMuted: () => muted,
    isPlaying,
    /** Feed an event by hand (the capture listeners already do this). Returns true if it counted. */
    gesture(e) { if (!isEligibleGesture(e)) return false; if (!isPlaying()) unlock(); return true; },
    setMuted(next) {
      next = !!next;
      if (next === muted) return;
      muted = next;
      store.set("music", muted ? "off" : "on");
      if (muted) stopMusic(); else unlock();
      emit();
    },
    toggle() { api.setMuted(!muted); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onMode(next, prev) { void next; void prev; }, // music never changes with the mode (the reader is silent)
    dispose() {
      disposed = true;
      stopMusic();
      for (const ev of EVENTS) win.removeEventListener(ev, onGesture, { capture: true });
      win.removeEventListener("pagehide", onPageHide);
      if (doc) doc.removeEventListener("visibilitychange", onVisibility);
      listeners.clear();
    },
  };
  return api;
}

function isEmbedded(win) {
  try { return /(?:^|[?&])embed=1(?:&|$)/.test(win.location.search); } catch { return true; }
}

export function initSound(app) {
  if (typeof window === "undefined" || typeof document === "undefined") { // node (contract tests): a silent handle
    return createSound({ store: app.store, win: new EventTarget(), embed: true });
  }
  const win = window;
  const q = new URLSearchParams(win.location.search);
  const stub = q.get("test") === "1";
  const embed = isEmbedded(win);
  const Real = win.AudioContext || win.webkitAudioContext;
  const sound = createSound({
    store: app.store, win, doc: document, embed, stub,
    AudioCtor: stub ? createStubAudio() : Real,
    fetchFn: stub ? stubFetch : (u) => fetch(u),
    url: new URL(MUSIC_URL, document.baseURI).href,
  });
  if (!embed) sound.dock = mountDock(sound, document);
  return sound;
}
