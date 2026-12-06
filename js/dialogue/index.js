// js/dialogue/index.js (P3-06): the playable talk loop. initDialogue(app) -> {open(id), close(), isOpen(), state(), talkables(), panel}
// Walk up to a figure (crowd.talkables()), "E · Talk to <Name>" shows (shared picker, places win inside a 0.5 m tie), E or a click
// on the figure opens TALK: crowd.hold(id) stops it and turns it to you, the camera eases to face it, the panel runs the engine
// (runtime.js + store.js). Esc or Leave shows the farewell once, then WALK. A reply with `open` goes to WALK and then opens the reader.
// The sim is frozen in TALK by the mode gate (crowd.update and world modules only run in WALK), so no world.pause() is needed; a
// world module that runs in TALK moves the camera, types the text and turns the held figure.
import { createTalk, registerTalkHooks } from "./runtime.js";
import { createStore } from "./store.js";
import { loadData } from "../data.js";
import { createPanel } from "./panel.js";
import { talkProvider, approachFor, yawToward } from "./talkable.js";

const EASE_SECONDS = 0.5;

async function loadChars() {
  const chars = {};
  try {
    const idx = await (await fetch("data/dialogue/index.json", { cache: "no-cache" })).json();
    await Promise.all(idx.ids.filter((id) => !id.startsWith("_")).map(async (id) => {
      try { const r = await fetch(`data/dialogue/${id}.json`, { cache: "no-cache" }); if (r.ok) chars[id] = await r.json(); } catch (_e) { /* one bad file never blocks the rest */ }
    }));
  } catch (_e) { /* no dialogue data: nothing is talkable */ }
  return chars;
}

export async function initDialogue(app, env = {}) {
  const win = env.win || window, doc = env.doc || document;
  const chars = env.chars || (await loadChars());
  const crowd = app.world && app.world.crowd;
  // P3-07: the real cast (data/cast.json: look, anchor, route) stands in town; only characters with a script become talkable
  if (crowd && crowd.addNamed) {
    const cast = env.cast || (await loadData("cast", { figures: [] }, env));
    // every cast figure stands in the world (placeholders too); only those with a script are talkable
    const ids = crowd.addNamed((cast && cast.figures) || [], { talk: (c) => !!chars[c.id] });
    if (crowd.talkables().length && app.bus) app.bus.emit("talk:available", {});
  }
  const reduced = () => !!((win.LOGAN_CAPS || {}).reducedMotion || (win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches));
  const safe = (k) => { try { return win[k]; } catch (_e) { return null; } };
  const store = createStore(safe("localStorage"), safe("sessionStorage"));
  const visitedApi = () => app.interact && app.interact.visited;
  const talk = createTalk({ store, chars, world: { visited: (id) => !!(visitedApi() && visitedApi().get().includes(id)), loop: () => (visitedApi() ? visitedApi().loop() : 1) } });
  if (app.hooks) registerTalkHooks(app, talk);

  let cur = null; // {fig, pending: {open}|null, ease}
  let removeEsc = null, pendingOpen = null;
  const mode = () => (app.mode ? app.mode.current : "WALK");
  const figure = (id) => (crowd ? crowd.talkables().find((t) => t.id === id) : null) || null;

  const panel = createPanel({
    doc, reduced,
    onChoose: (i) => choose(i),
    onClose: () => end(),
  });
  if (app.ui) app.ui.mount("dialogue", panel.el); else doc.body.appendChild(panel.el);

  const echoOf = (v) => { const c = chars[v.id]; return (c && c.nodes[v.node] && c.nodes[v.node].echo) || null; };

  function choose(i) {
    if (!cur || cur.farewell) return;
    const out = talk.choose(i);
    if (!out.ended) return panel.showView(out, echoOf(out));
    if (out.effects && out.effects.open) { pendingOpen = out.effects.open; return end(); } // a Build reply: straight to the reader
    farewell(out.farewell);
  }
  function farewell(text) {
    cur.farewell = true;
    panel.showFarewell(text || "Take care now.");
  }
  function leave() { // Esc: the farewell line once, then WALK (a second Esc skips the wait)
    if (!cur) return false;
    if (cur.farewell) { end(); return true; }
    const out = talk.leave();
    farewell(out && out.farewell);
    return true;
  }
  function end() {
    if (!cur) return;
    const c = cur;
    cur = null;
    if (removeEsc) { removeEsc(); removeEsc = null; }
    panel.hide();
    doc.removeEventListener("keydown", onKey, true);
    if (crowd) crowd.release(c.fig.id);
    talk.leave();
    if (mode() === "TALK") app.mode.request("WALK"); // controls resume, focus returns to the canvas
    const open = pendingOpen; pendingOpen = null;
    if (open && app.interact) app.interact.openPlace(open, { via: "dialogue" });
  }
  function onKey(e) { if (cur && panel.key(e)) e.stopPropagation(); }

  function open(id) {
    if (cur || mode() !== "WALK") return false;
    const fig = figure(id);
    if (!fig || !chars[fig.char] || (app.interact && app.interact.isOpen())) return false;
    if (!app.mode.request("TALK")) return false;
    cur = { fig, farewell: false, ease: reduced() ? 1 : 0 };
    const view = talk.begin(fig.char);
    if (crowd) crowd.hold(fig.id);
    panel.open(view.name, chars[fig.char]);
    panel.showView(view, echoOf(view));
    doc.addEventListener("keydown", onKey, true);
    const input = app.controls && app.controls.input;
    if (input && input.pushEsc) removeEsc = input.pushEsc(() => leave());
    if (app.bus) app.bus.emit("talk:open", { id: fig.id, char: fig.char });
    return true;
  }

  // ---- prompt: join the shared picker; E calls activate ----
  if (app.interact && app.interact.addProvider && crowd) app.interact.addProvider(talkProvider(() => crowd.talkables(), (t) => open(t.id)));

  // ---- per-frame work in TALK: camera ease, held figure turns, typing ----
  const faceTarget = () => { const p = app.controls.pose(), f = figure(cur.fig.id) || cur.fig; return { p, yaw: yawToward(p.x, p.z, f.x, f.z) }; };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  if (app.world && app.world.register) app.world.register({
    runIn: ["TALK"],
    update(dt) {
      if (!cur) return;
      const p = app.controls.pose();
      if (crowd) crowd.holdTick(dt, p);
      if (cur.ease < 1 || Math.abs(wrap(faceTarget().yaw - p.yaw)) > 0.02) {
        const { yaw } = faceTarget();
        cur.ease = Math.min(1, cur.ease + dt / EASE_SECONDS);
        const k = reduced() ? 1 : Math.min(1, dt * 8);
        app.controls.setPose({ x: p.x, z: p.z, yaw: p.yaw + wrap(yaw - p.yaw) * k, pitch: p.pitch || 0 });
      }
      panel.tick(dt);
    },
  });

  // anything else that leaves TALK (G, mode change) tidies up quietly
  // (also releases any held figure when the mode changed behind end(): the figure can never stay frozen)
  if (app.bus) app.bus.on("mode:enter", (e) => {
    if (!e || e.mode === "TALK") return;
    if (cur) { cur.farewell = true; end(); }
    if (crowd && crowd.held) for (const id of crowd.held()) crowd.release(id);
  });

  // ---- click on a figure: walk up, then open ----
  const c = app.controls;
  if (c && c.setClickResolver && crowd) c.setClickResolver((hit, ev) => {
    if (mode() !== "WALK") return false;
    const t = clickedFigure(app, win, crowd.talkables(), ev);
    if (!t) return false;
    const pose = c.pose(), go = approachFor(pose, t);
    if (!go) return open(t.id) || true;
    c.walkTo(go, { onArrive: () => open(t.id) });
    return true;
  });

  // ---- the help card gets its row once someone can be talked to ----
  const offerRow = () => { // once someone can be talked to; help.js may load after this module, so look the hook up when needed
    const add = app.hooks && app.hooks.get("help.addRow");
    if (!add || !crowd || !crowd.talkables().length) return false;
    add({ id: "talk", keys: ["E"], action: "Talk", note: "Walk up to a character" }, "map");
    return true;
  };
  if (!offerRow() && app.bus) app.bus.on("talk:available", offerRow);

  const api = { open, close: leave, isOpen: () => !!cur, state: () => ({ open: !!cur, id: cur ? cur.fig.id : null, panel: panel.state(), talk: talk.state() }), talkables: () => (crowd ? crowd.talkables() : []), panel, talk, store };
  if (app.hooks) {
    app.hooks.register("dialogue.state", api.state);
    // test only: make an existing crowd figure talkable. (id, char) -> {id, x, z} or null.
    if (/[?&]test=1/.test(win.location.search)) app.hooks.register("dialogue.fixture", (id, char = "dolores") => {
      if (!crowd || !crowd.setTalkable(id, { name: (chars[char] && chars[char].name) || char, char })) return null;
      if (app.bus) app.bus.emit("talk:available", {});
      const t = crowd.talkables().find((q) => q.id === id);
      return t ? { id, x: t.x, z: t.z } : null;
    });
  }
  return api;
}

/** Nearest talkable whose body (a vertical segment 0.2 to 1.8 m) lies within a few pixels of the click. */
export function clickedFigure(app, win, list, ev) {
  const cam = app.three && app.three.camera;
  if (!cam || !list.length) return null;
  cam.updateMatrixWorld();
  const r = app.three.canvas.getBoundingClientRect();
  const proj = (x, y, z) => { const v = vec.set(x, y, z).project(cam); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, ok: v.z > -1 && v.z < 1 }; };
  let best = null;
  const vec = cam.position.clone();
  for (const t of list) {
    const a = proj(t.x, 0.2, t.z), b = proj(t.x, 1.8, t.z);
    if (!a.ok || !b.ok) continue;
    const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((ev.x - a.x) * dx + (ev.y - a.y) * dy) / L2));
    const d = Math.hypot(ev.x - (a.x + dx * k), ev.y - (a.y + dy * k));
    const tol = Math.max(14, Math.sqrt(L2) * 0.18); // about 0.3 m either side of the body
    if (d <= tol && (!best || d < best.d)) best = { t, d };
  }
  return best && best.t;
}
