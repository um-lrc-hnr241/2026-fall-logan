import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { createBus } from "../../js/bus.js";
import { createStore } from "../../js/store.js";
import { createMode } from "../../js/mode.js";
import { createInput } from "../../js/controls/input.js";
import { initInteract } from "../../js/interact/places.js";
import { embedHref, pageHref } from "../../js/interact/reader.js";
import { comingTown } from "./coming-fixture.mjs";
import { makeDoc, makeWin } from "./interact-fakedom.mjs";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
function mem() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }

function rig({ search = "", mode = "WALK", local = mem(), session = mem(), town: townData = town } = {}) {
  const doc = makeDoc(), win = makeWin(search);
  const log = [];
  const canvas = doc.createElement("canvas");
  doc.body.appendChild(canvas);
  const layout = createLayout(townData);
  const input = createInput(null, null); // key router without a window: tests call handleKeyDown directly
  let pose = { ...layout.approach("build-3"), pitch: 0 };
  const controls = {
    input, paused: false, look: false,
    pose: () => ({ ...pose }),
    setPose(p) { pose = { ...p }; },
    cancelWalk() { log.push("cancelWalk"); },
    pause() { controls.paused = true; log.push("controls.pause"); },
    resume() { controls.paused = false; log.push("controls.resume"); },
    lookMode: () => controls.look,
    onMode(next) { if (next === "WALK") controls.resume(); else controls.pause(); },
  };
  const world = {
    targets: [], visitedIds: [],
    setVisited(id) { world.visitedIds.push(id); }, pause() { log.push("world.pause"); }, resume() { log.push("world.resume"); },
  };
  const toasts = [];
  const app = {
    three: { canvas }, layout, data: { town: townData }, bus: createBus(), store: createStore({ local, session }),
    controls, world, hud: { toast: (t) => toasts.push(t), setPrompt() {}, onMode() {} }, mode: null,
  };
  app.mode = createMode(app);
  if (mode !== "LANDING") { app.mode.request("FLY_IN"); app.mode.request("WALK"); }
  if (mode === "MAP") { app.mode.request("FLY_UP"); app.mode.request("MAP"); }
  const interact = initInteract(app, { win, doc });
  app.interact = interact;
  app.mode.request; // handles get onMode through createMode: interact is read from app
  return { app, doc, win, log, toasts, interact, controls, world, canvas, input, layout };
}
const frame = (r) => r.doc.body.find((n) => n.tagName === "IFRAME");
const shell = (r) => r.doc.getElementById("reader");
const press = (r, code, target = null) => r.input.handleKeyDown({ code, target, repeat: false });

test("embedHref / pageHref: embed=1 before the hash, replaced if present, stripped for the top-level link", () => {
  assert.equal(embedHref("archive/builds/build-3.html"), "archive/builds/build-3.html?embed=1");
  assert.equal(embedHref("archive/team.html#build-2"), "archive/team.html?embed=1#build-2");
  assert.equal(embedHref("archive/x.html?a=1&embed=0#h"), "archive/x.html?a=1&embed=1#h");
  assert.equal(pageHref("archive/team.html?embed=1#build-2"), "archive/team.html#build-2");
  assert.equal(pageHref("archive/x.html?a=1&embed=1"), "archive/x.html?a=1");
  assert.equal(pageHref("archive/builds/build-3.html"), "archive/builds/build-3.html");
});

test("openPlace opens an overlay: dialog, aria-modal, data-reader, data-no-game-keys, iframe with embed=1, Open as a page link", () => {
  const r = rig();
  assert.equal(r.interact.openPlace("build-3"), true);
  const el = shell(r);
  assert.equal(el.getAttribute("role"), "dialog");
  assert.equal(el.getAttribute("aria-modal"), "true");
  assert.equal(el.getAttribute("data-reader"), "build-3");
  assert.ok(el.hasAttribute("data-no-game-keys"));
  assert.equal(el.getAttribute("aria-label"), "BUILD 3 · The Hotel");
  assert.equal(frame(r).getAttribute("src"), "archive/builds/build-3.html?embed=1");
  const link = el.find((n) => n.tagName === "A");
  assert.equal(link.getAttribute("href"), "archive/builds/build-3.html");
  assert.equal(link.textContent, "Open as a page");
  assert.equal(el.find((n) => n.tagName === "BUTTON").textContent, "CloseEsc");
  assert.equal(r.interact.isOpen(), true);
  assert.equal(r.app.mode.current, "READER");
  assert.equal(r.controls.paused, true);
  assert.ok(r.log.includes("world.pause"));
  assert.equal(r.doc.activeElement, frame(r), "focus moves into the iframe");
});

test("a host opens its member page; the same function serves every route and keeps the cancel-pending-work step", () => {
  const r = rig();
  assert.equal(r.interact.openPlace("host-kaylee"), true);
  assert.equal(frame(r).getAttribute("src"), "archive/members/kaylee.html?embed=1");
  assert.ok(r.log.includes("cancelWalk"));
});

test("coming places never open: toast with the factual string, no overlay, no mode change, nothing visited", () => {
  const r = rig({ town: comingTown(town) });
  assert.equal(r.interact.openPlace("build-8"), false);
  assert.equal(shell(r), null);
  assert.equal(r.app.mode.current, "WALK");
  assert.deepEqual(r.toasts, ["BUILD 8 · Opens when it is posted"]);
  assert.deepEqual(r.app.store.visited(), []);
  assert.equal(r.interact.openPlace("no-such-place"), false);
});

test("E opens the place in front of you; E facing nothing does nothing; E on a coming place toasts", () => {
  const r = rig({ town: comingTown(town) });
  press(r, "KeyE");
  assert.equal(r.interact.isOpen(), true);
  assert.equal(frame(r).getAttribute("src"), "archive/builds/build-3.html?embed=1");
  r.interact.closeReader();
  r.controls.setPose({ x: 0, z: 30, yaw: 0 });
  press(r, "KeyE");
  assert.equal(r.interact.isOpen(), false);
  r.controls.setPose(r.layout.approach("build-8"));
  press(r, "KeyE");
  assert.equal(r.interact.isOpen(), false);
  assert.deepEqual(r.toasts, ["BUILD 8 · Opens when it is posted"]);
});

test("E is ignored outside WALK (map, landing) and while the reader is already open", () => {
  const m = rig({ mode: "MAP" });
  press(m, "KeyE");
  assert.equal(m.interact.isOpen(), false);
  const l = rig({ mode: "LANDING" });
  press(l, "KeyE");
  assert.equal(l.interact.isOpen(), false);
  assert.equal(l.interact.openPlace("build-3"), false, "a click-arrival that lost its mode does not open");
  const w = rig();
  w.interact.openPlace("build-3");
  assert.equal(w.interact.openPlace("build-1"), false);
  assert.equal(shell(w).getAttribute("data-reader"), "build-3");
});

test("LANDING never opens a place, even with ?view=fp (WP12a removed the dev affordance)", () => {
  const r = rig({ mode: "LANDING", search: "?test=1&force3d=1&view=fp" });
  press(r, "KeyE");
  assert.equal(r.interact.isOpen(), false);
  assert.equal(r.app.mode.current, "LANDING");
});

test("opening marks visited (store, logan:visited, world.setVisited); close does not", () => {
  const r = rig();
  const seen = [];
  r.win.addEventListener("logan:visited", (e) => seen.push(e.detail.id));
  r.interact.openPlace("build-3");
  assert.deepEqual(r.app.store.visited(), ["build-3"]);
  assert.deepEqual(seen, ["build-3"]);
  assert.ok(r.world.visitedIds.includes("build-3"));
  r.interact.closeReader();
  assert.deepEqual(r.app.store.visited(), ["build-3"]);
  assert.deepEqual(r.interact.progress(), { loop: 1, visited: 1, total: town.places.filter((p) => p.kind === "building" && p.status === "open").length });
});

test("visited on load: previously stored ids are ignored and removed (every load is a fresh visit)", () => {
  const local = mem();
  local.setItem("logan3d.visited", JSON.stringify(["build-3", "ghost"]));
  const r = rig({ local });
  assert.deepEqual(r.world.visitedIds, []);
  assert.equal(local.getItem("logan3d.visited"), null);
});

test("history policy: opening pushes exactly one entry; Close, Esc, Back and postMessage all end at one close", () => {
  for (const how of ["close", "esc", "back", "message", "messageClose"]) {
    const r = rig();
    const before = r.win.history.length;
    r.interact.openPlace("build-3");
    assert.equal(r.win.history.length, before + 1, how + ": one entry");
    assert.deepEqual(r.win.history.state, { reader: "build-3" });
    if (how === "close") shell(r).find((n) => n.tagName === "BUTTON").dispatch("click");
    if (how === "esc") assert.equal(r.input.handleKeyDown({ code: "Escape", target: frame(r) }), true);
    if (how === "back") r.win.history.back();
    if (how === "message") r.win.message("logan:esc", frame(r).contentWindow);
    if (how === "messageClose") r.win.message("logan:close", frame(r).contentWindow);
    assert.equal(shell(r), null, how + ": closed");
    assert.equal(r.interact.isOpen(), false);
    assert.equal(r.win.history.state, null, how + ": the pushed entry is gone");
    assert.equal(r.app.mode.current, "WALK");
    assert.equal(r.controls.paused, false);
    assert.equal(r.controls.input.escDepth(), 0, how + ": esc layer removed");
    assert.ok(r.log.includes("world.resume"));
    // reopen works after any exit
    assert.equal(r.interact.openPlace("build-1"), true);
  }
});

test("messages from anything but our own iframe are ignored; unrelated messages too", () => {
  const r = rig();
  r.interact.openPlace("build-3");
  r.win.message("logan:esc", { other: true });
  r.win.message("logan:esc", frame(r).contentWindow, "http://evil.example");
  r.win.message("hello", frame(r).contentWindow);
  r.win.message({ x: 1 }, frame(r).contentWindow);
  assert.equal(r.interact.isOpen(), true);
});

test("iframe-internal navigation adds no top-level history (the frame uses location.replace); Back still closes once", () => {
  const r = rig();
  r.interact.openPlace("build-3");
  const len = r.win.history.length;
  frame(r).dispatch("load"); frame(r).dispatch("load"); // member -> team build -> bibliography are frame loads
  assert.equal(r.win.history.length, len);
  r.win.history.back();
  assert.equal(r.interact.isOpen(), false);
  assert.equal(r.win.history.length, len, "back moved within the one pushed entry, nothing else was touched");
});

test("Esc order: reader on top of the stack closes before anything under it; with the reader shut Esc is not ours", () => {
  const r = rig();
  const order = [];
  r.controls.input.pushEsc(() => { order.push("under"); return true; });
  r.interact.openPlace("build-3");
  r.input.handleKeyDown({ code: "Escape", target: null });
  assert.equal(r.interact.isOpen(), false);
  assert.deepEqual(order, [], "the reader consumed the first Esc");
  r.input.handleKeyDown({ code: "Escape", target: null });
  assert.deepEqual(order, ["under"]);
});

test("same-origin Esc fallback: the frame document's keydown closes the reader, attached once per document", () => {
  const r = rig();
  r.interact.openPlace("build-3");
  const f = frame(r);
  f.dispatch("load"); f.dispatch("load");
  assert.equal(f.contentDocument.listeners.keydown.length, 1);
  f.contentDocument.listeners.keydown[0]({ key: "a" });
  assert.equal(r.interact.isOpen(), true);
  f.contentDocument.listeners.keydown[0]({ key: "Escape" });
  assert.equal(r.interact.isOpen(), false);
});

test("focus trap: sentinels bounce focus (end -> Close, start -> frame), outside focus returns to Close, Shift+Tab from Close wraps to the frame", () => {
  const r = rig();
  r.interact.openPlace("build-3");
  const el = shell(r);
  const sentinels = el.findAll((n) => n.attrs.tabindex === "0");
  assert.equal(sentinels.length, 2);
  const close = el.find((n) => n.tagName === "BUTTON");
  sentinels[1].focus();
  assert.equal(r.doc.activeElement, close);
  sentinels[0].focus();
  assert.equal(r.doc.activeElement, frame(r));
  const outside = r.doc.createElement("button");
  r.doc.body.appendChild(outside);
  outside.focus();
  assert.equal(r.doc.activeElement, close, "focus cannot leave the dialog");
  close.focus();
  const ev = { key: "Tab", shiftKey: true };
  el.dispatch("keydown", ev);
  assert.equal(r.doc.activeElement, frame(r));
  assert.equal(ev.defaultPrevented, true);
});

test("focus restore: back to the opener, or the canvas when the opener is gone", () => {
  const r = rig();
  const opener = r.doc.createElement("button");
  r.doc.body.appendChild(opener);
  opener.focus();
  r.interact.openPlace("build-3");
  assert.notEqual(r.doc.activeElement, opener);
  r.interact.closeReader();
  assert.equal(r.doc.activeElement, opener);

  const r2 = rig();
  r2.canvas.focus();
  const gone = r2.doc.createElement("button");
  r2.doc.body.appendChild(gone);
  gone.focus();
  r2.interact.openPlace("build-3");
  gone.remove();
  r2.interact.closeReader();
  assert.equal(r2.doc.activeElement, r2.canvas);
});

test("focus trap listeners are gone after close (focusing elsewhere is free again)", () => {
  const r = rig();
  r.interact.openPlace("build-3");
  r.interact.closeReader();
  const other = r.doc.createElement("button");
  r.doc.body.appendChild(other);
  other.focus();
  assert.equal(r.doc.activeElement, other);
  assert.equal((r.doc.listeners.focusin || new Set()).size, 0);
});

test("the mode returns to where it came from (WALK or MAP) after a round trip", () => {
  const r = rig();
  r.interact.openPlace("build-3");
  r.interact.closeReader();
  assert.equal(r.app.mode.current, "WALK");
  const m = rig({ mode: "MAP" });
  m.interact.openPlace("build-3");
  assert.equal(m.app.mode.current, "READER");
  m.interact.closeReader();
  assert.equal(m.app.mode.current, "MAP");
  assert.equal(m.controls.paused, true, "controls stay paused on the map");
});

test("a mode change from elsewhere (not READER) closes the overlay without a second mode request", () => {
  const r = rig();
  r.interact.openPlace("build-3");
  r.interact.onMode("WALK", "READER");
  assert.equal(shell(r), null);
  assert.equal(r.win.history.state, null);
});

test("look mode comes back only after a Close click (a gesture)", () => {
  const r = rig();
  const keys = [];
  r.controls.input.on("KeyL", () => keys.push("L"));
  r.controls.look = true;
  r.interact.openPlace("build-3");
  r.controls.look = false; // pause released it
  r.win.message("logan:esc", frame(r).contentWindow);
  assert.deepEqual(keys, [], "Esc does not try to re-lock");
  r.controls.look = true;
  r.interact.openPlace("build-3");
  r.controls.look = false;
  shell(r).find((n) => n.tagName === "BUTTON").dispatch("click");
  assert.deepEqual(keys, ["L"], "the Close click asks for look mode again");
  const plain = rig();
  const k2 = [];
  plain.controls.input.on("KeyL", () => k2.push("L"));
  plain.interact.openPlace("build-3");
  shell(plain).find((n) => n.tagName === "BUTTON").dispatch("click");
  assert.deepEqual(k2, [], "never if it was not on");
});

test("never touches the music: the reader does not navigate the top window or call sound", () => {
  const r = rig();
  r.app.sound = { toggle() { throw new Error("sound touched"); }, status() { throw new Error("sound touched"); }, onMode() {} };
  r.interact.openPlace("build-3");
  r.interact.closeReader();
  r.interact.openPlace("build-1");
  r.win.history.back();
  assert.equal(r.interact.isOpen(), false);
  assert.equal(r.win.location.search, "");
});

test("state() mirrors the hooks contract: prompt id, readerOpen, visited, loop", () => {
  const r = rig();
  assert.deepEqual(Object.keys(r.interact.state()).sort(), ["door", "loop", "prompt", "readerOpen", "visited"]);
  assert.equal(r.interact.state().readerOpen, false);
  r.interact.openPlace("build-3");
  const { door, ...rest } = r.interact.state();
  assert.deepEqual(rest, { prompt: null, readerOpen: true, visited: ["build-3"], loop: 1 });
  assert.equal(typeof door.cooldown, "number");
});

// ---- R6: the door trigger through the real interact + mode machine -------------------------------------------
function doorWalk(r, id, { speed = 7, dt = 1 / 60, frames = 120 } = {}) {
  const p = r.layout.place(id), n = { x: Math.sin(p.rot), z: Math.cos(p.rot) };
  const a = r.layout.approach(id);
  r.controls.setPose({ ...a });
  r.interact.update(dt);
  const opens = [];
  r.app.bus.on("place:open", (e) => opens.push(e));
  for (let i = 0; i < frames && !r.interact.isOpen(); i++) {
    const c = r.controls.pose();
    r.controls.setPose({ x: c.x - n.x * speed * dt, z: c.z - n.z * speed * dt, yaw: c.yaw });
    r.interact.update(dt);
  }
  return opens;
}

test("R6: walking into a door opens the reader like E, with via door, then closing pushes the player back to the approach", () => {
  const r = rig();
  const opens = doorWalk(r, "build-1");
  assert.deepEqual(opens, [{ id: "build-1", via: "door" }]);
  assert.equal(r.app.mode.current, "READER");
  assert.equal(r.interact.state().readerOpen, true);
  assert.ok(frame(r).getAttribute("src").includes("build-1"));
  r.interact.closeReader();
  assert.equal(r.app.mode.current, "WALK");
  const a = r.layout.approach("build-1"), p = r.controls.pose();
  assert.ok(Math.hypot(p.x - a.x, p.z - a.z) < 1e-9);
  assert.ok(Math.abs(p.yaw - (a.yaw + Math.PI)) < 1e-9);
  for (let i = 0; i < 120; i++) r.interact.update(1 / 60);
  assert.equal(r.interact.isOpen(), false, "nothing re-opens by itself");
});

test("polish: close after ANY open leaves the player at the approach point facing the street (E, click-arrival, door, map Read it)", () => {
  const ids = ["build-3", "build-1", "host-ian"];
  const checkPose = (r, id, label) => {
    const a = r.layout.approach(id), p = r.controls.pose();
    assert.ok(Math.hypot(p.x - a.x, p.z - a.z) < 1e-9, `${label}: at the approach point`);
    assert.ok(Math.abs(Math.atan2(Math.sin(p.yaw - a.yaw - Math.PI), Math.cos(p.yaw - a.yaw - Math.PI))) < 1e-9, `${label}: facing away from the door`);
  };
  for (const id of ids) {
    // E: openPlace with no via (the prompt route)
    const e = rig();
    e.controls.setPose({ ...e.layout.approach(id), pitch: 0 });
    e.interact.openPlace(id);
    e.interact.closeReader();
    assert.equal(e.app.mode.current, "WALK");
    checkPose(e, id, `E ${id}`);
    // click-to-walk arrival: via "click", nose to the door (arrival yaw = approach yaw)
    const c = rig();
    c.controls.setPose({ ...c.layout.approach(id), pitch: 0 });
    c.interact.openPlace(id, { via: "click" });
    c.interact.closeReader();
    checkPose(c, id, `click ${id}`);
    // Esc closes the same way
    const k = rig();
    k.controls.setPose({ ...k.layout.approach(id), pitch: 0 });
    k.interact.openPlace(id);
    k.input.handleKeyDown({ code: "Escape", target: null });
    checkPose(k, id, `Esc ${id}`);
    // map "Read it": back on MAP, pose is the approach point so leaving the map lands in the street
    const m = rig({ mode: "MAP" });
    m.interact.openPlace(id, { via: "map" });
    m.interact.closeReader();
    assert.equal(m.app.mode.current, "MAP");
    checkPose(m, id, `map ${id}`);
  }
  // the 1.5 s door cooldown still holds after any close
  const r = rig();
  r.interact.openPlace("build-3");
  r.interact.closeReader();
  assert.equal(r.interact.threshold.cooldown(), 1.5);
});

test("polish: a place that did not open (coming) leaves no push-back behind", () => {
  const r = rig({ town: comingTown(town) });
  const before = r.controls.pose();
  assert.equal(r.interact.openPlace("build-8"), false);
  assert.equal(r.interact.threshold.state().pending, null);
  assert.deepEqual(r.controls.pose(), before);
});

test("polish: the town's top strip hides while the reader is open and comes back on close (html[data-reader-open])", () => {
  const r = rig();
  const root = r.doc.documentElement;
  assert.equal(root.getAttribute("data-reader-open"), null);
  r.interact.openPlace("build-3");
  assert.equal(root.getAttribute("data-reader-open"), "build-3");
  r.interact.closeReader();
  assert.equal(root.getAttribute("data-reader-open"), null);
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(html, /html\[data-reader-open\] #landing\s*\{\s*display:\s*none/);
  assert.ok(/<a id="skip"/.test(html), "the Skip link stays in the page for every other mode");
  const src = readFileSync(new URL("../../js/interact/reader.js", import.meta.url), "utf8");
  assert.match(src, /\.reader \{[^}]*top: 0;/, "the reader overlay starts at the very top of the viewport");
});

test("R6: a coming building's door toasts and opens nothing; a host is unaffected", () => {
  const r = rig({ town: comingTown(town) });
  const opens = doorWalk(r, "build-8", { frames: 90 });
  assert.deepEqual(opens, []);
  assert.equal(r.interact.isOpen(), false);
  assert.equal(r.app.mode.current, "WALK");
  assert.equal(r.toasts.length, 1);
});

test("R6: nothing fires outside WALK (reader open, map)", () => {
  const r = rig({ mode: "MAP" });
  const opens = doorWalk(r, "build-1", { frames: 60 });
  assert.deepEqual(opens, []);
});

test("history: Back closes the reader, Forward reopens it in WALK with no extra entry; Forward in another mode drops the dead state", () => {
  const r = rig();
  r.interact.openPlace("build-1");
  const len = r.win.history.length;
  r.win.history.back();
  assert.equal(r.interact.isOpen(), false);
  r.win.history.forward();
  assert.equal(r.interact.isOpen(), true, "Forward lands on {reader} and reopens it");
  assert.equal(r.interact.reader.current(), "build-1");
  assert.equal(r.win.history.length, len, "no duplicate entry");
  r.interact.closeReader();
  assert.equal(r.app.mode.current, "WALK");
  assert.equal(r.win.history.state, null);

  const m = rig();
  m.interact.openPlace("build-1");
  m.win.history.back();
  assert.equal(m.app.mode.request("FLY_UP"), true);
  m.win.history.forward();
  assert.equal(m.interact.isOpen(), false, "not WALK: no reopen");
  assert.equal(m.win.history.state, null, "dead {reader} state replaced away");
});
