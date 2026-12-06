import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../../js/store.js";
import { createSound, createStubAudio, isEligibleGesture, MUSIC_URL } from "../../js/ui/sound.js";
import { dockLabel, dockState } from "../../js/ui/sound-dock.js";

const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const settle = () => new Promise((r) => setTimeout(r, 0));
const ev = (type, extra = {}) => { const e = new Event(type); for (const [k, v] of Object.entries(extra)) Object.defineProperty(e, k, { value: v }); return e; };
const targetIn = (sel) => ({ closest: (s) => (s.split(",").map((x) => x.trim()).includes(sel) ? {} : null) });

function rig({ local = {}, session = {}, embed = false, fetchFail = false } = {}) {
  let clock = 0;
  const Ctor = createStubAudio({ now: () => clock * 1000 });
  const fetches = [];
  const store = createStore({ local: mem(local), session: mem(session) });
  const win = new EventTarget();
  const sound = createSound({
    store, win, embed, AudioCtor: Ctor, url: MUSIC_URL,
    fetchFn: async (u) => { fetches.push(u); if (fetchFail) throw new Error("net"); return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) }; },
    setIntervalFn: () => 1, clearIntervalFn: () => {},
  });
  return { sound, win, store, fetches, tick: (s) => { clock += s; } };
}

test("eligible gestures: clicks and keys count; Skip, dock, reader, Tab, Esc, modifiers and shortcuts do not", () => {
  assert.equal(isEligibleGesture(ev("click", { button: 0, target: {} })), true);
  assert.equal(isEligibleGesture(ev("keydown", { key: "Enter", target: {} })), true);
  assert.equal(isEligibleGesture(ev("keydown", { key: "w", target: {} })), true);
  assert.equal(isEligibleGesture(ev("click", { button: 0, target: targetIn("[data-skip]") })), false);
  assert.equal(isEligibleGesture(ev("pointerdown", { button: 0, target: targetIn(".sound-dock") })), false);
  assert.equal(isEligibleGesture(ev("click", { button: 0, target: targetIn("[data-reader]") })), false);
  assert.equal(isEligibleGesture(ev("keydown", { key: "Tab", target: {} })), false);
  assert.equal(isEligibleGesture(ev("keydown", { key: "Escape", target: {} })), false);
  assert.equal(isEligibleGesture(ev("keydown", { key: "Shift", target: {} })), false);
  assert.equal(isEligibleGesture(ev("keydown", { key: "r", metaKey: true, target: {} })), false);
  assert.equal(isEligibleGesture(ev("click", { button: 2, target: {} })), false);
  assert.equal(isEligibleGesture(ev("mousemove", { target: {} })), false);
  assert.equal(isEligibleGesture(null), false);
});

test("nothing is fetched or created before the first eligible gesture", async () => {
  const r = rig();
  await settle();
  assert.deepEqual(r.fetches, []);
  assert.deepEqual(r.sound.status(), { playing: false, muted: false, loaded: false, position: 0, state: "none", gestured: false, stub: false });
  r.win.dispatchEvent(ev("click", { button: 0, target: targetIn("[data-skip]") }));
  r.win.dispatchEvent(ev("keydown", { key: "Tab", target: {} }));
  await settle();
  assert.deepEqual(r.fetches, [], "Skip and Tab do not start the music");
});

test("first eligible gesture fetches once, plays, loops, and position advances", async () => {
  const r = rig();
  r.win.dispatchEvent(ev("keydown", { key: "Enter", target: {} }));
  await settle();
  assert.deepEqual(r.fetches, [MUSIC_URL]);
  let s = r.sound.status();
  assert.equal(s.playing, true);
  assert.equal(s.loaded, true);
  assert.equal(r.store.session.get("music.playing"), 1);
  r.win.dispatchEvent(ev("click", { button: 0, target: {} }));
  await settle();
  assert.equal(r.fetches.length, 1, "later gestures do not refetch");
  r.tick(10);
  assert.equal(r.sound.status().position, 10);
  r.tick(90); // 100 s total: wraps at 98 s
  assert.equal(r.sound.status().position, 2);
});

test("mute persists, stops, saves the position; unmute resumes from it", async () => {
  const r = rig();
  r.win.dispatchEvent(ev("click", { button: 0, target: {} }));
  await settle();
  r.tick(30);
  r.sound.setMuted(true);
  assert.equal(r.store.get("music"), "off");
  assert.equal(r.store.session.get("music.playing"), null);
  assert.equal(r.store.session.get("music.pos"), 30);
  assert.equal(r.sound.status().playing, false);
  r.tick(20);
  assert.equal(r.sound.status().position, 30, "position frozen while muted");
  r.sound.setMuted(false);
  assert.equal(r.store.get("music"), "on");
  assert.equal(r.sound.status().playing, true);
  r.tick(5);
  assert.equal(r.sound.status().position, 35);
});

test("muted from storage: gestures do nothing and nothing is fetched", async () => {
  const r = rig({ local: { "logan3d.music": '"off"' } });
  assert.equal(r.sound.isMuted(), true);
  r.win.dispatchEvent(ev("click", { button: 0, target: {} }));
  r.win.dispatchEvent(ev("keydown", { key: "a", target: {} }));
  await settle();
  assert.deepEqual(r.fetches, []);
  assert.equal(r.sound.status().state, "none");
});

test("muting before any gesture is remembered and fetches nothing; unmuting starts (dock click is the gesture)", async () => {
  const r = rig();
  r.sound.setMuted(true);
  await settle();
  assert.deepEqual(r.fetches, []);
  r.sound.setMuted(false);
  await settle();
  assert.equal(r.fetches.length, 1);
  assert.equal(r.sound.status().playing, true);
});

test("starts at the saved position from sessionStorage", async () => {
  const r = rig({ session: { "logan3d.music.pos": "41.5" } });
  r.win.dispatchEvent(ev("click", { button: 0, target: {} }));
  await settle();
  assert.equal(r.sound.status().position, 41.5);
  r.tick(1);
  assert.equal(r.sound.status().position, 42.5);
});

test("a failed fetch is retried by the next gesture", async () => {
  let n = 0;
  const store = createStore({ local: mem(), session: mem() });
  const win = new EventTarget();
  const Ctor = createStubAudio();
  const sound = createSound({
    store, win, AudioCtor: Ctor, setIntervalFn: () => 1, clearIntervalFn: () => {},
    fetchFn: async () => { n++; if (n === 1) throw new Error("net"); return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) }; },
  });
  win.dispatchEvent(ev("click", { button: 0, target: {} }));
  await settle();
  assert.equal(sound.status().loaded, false);
  win.dispatchEvent(ev("click", { button: 0, target: {} }));
  await settle();
  assert.equal(n, 2);
  assert.equal(sound.status().playing, true);
});

test("embed is inert: no listeners, no audio, no fetch, status stays silent", async () => {
  const r = rig({ embed: true });
  r.win.dispatchEvent(ev("click", { button: 0, target: {} }));
  r.sound.setMuted(false);
  r.sound.gesture(ev("click", { button: 0, target: {} }));
  await settle();
  assert.deepEqual(r.fetches, []);
  assert.equal(r.sound.status().state, "none");
  assert.equal(r.sound.status().playing, false);
});

test("corrupt storage never throws", () => {
  const r = rig({ local: { "logan3d.music": "{{" }, session: { "logan3d.music.pos": "abc" } });
  assert.equal(r.sound.isMuted(), false);
  assert.equal(r.sound.status().position, 0);
});

test("dispose removes the gesture listeners", async () => {
  const r = rig();
  r.sound.dispose();
  r.win.dispatchEvent(ev("click", { button: 0, target: {} }));
  await settle();
  assert.deepEqual(r.fetches, []);
});

test("subscribers hear mute changes; dock labels follow state", () => {
  const r = rig();
  const seen = [];
  r.sound.subscribe((s) => seen.push(s.muted));
  r.sound.toggle();
  r.sound.toggle();
  assert.deepEqual([...new Set(seen)], [true, false]);
  assert.equal(seen[0], true);
  assert.equal(dockLabel(true), "Unmute");
  assert.equal(dockLabel(false), "Mute");
  assert.equal(dockState({ muted: true, playing: false }), "muted");
  assert.equal(dockState({ muted: false, playing: true }), "playing");
  assert.equal(dockState({ muted: false, playing: false }), "waiting");
});
