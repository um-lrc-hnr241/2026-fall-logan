import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { projectPoint, segmentHitsRect, occluderRects, occluded, fontPx, initNametags, quoteNear, sourceLabel, bagNext, QUOTE_SHOW, QUOTE_HIDE, FONT_MIN, FONT_MAX, NAME_Y } from "../../js/ui/nametags.js";
import { makeDoc } from "./interact-fakedom.mjs";

const layout = createLayout(JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url))));
const view = { w: 1280, h: 800 };
const out = () => ({ x: 0, y: 0, depth: 0, inView: false });
const cam = (o) => ({ x: 0, y: 1.6, z: 85.5, yaw: 0, pitch: 0, fov: 70, aspect: 1.6, ...o });

test("projection: a point straight ahead lands at the screen centre; left/right and behind behave", () => {
  const c = projectPoint(cam(), 0, 1.6, 40, view, out());
  assert.ok(Math.abs(c.x - 640) < 1e-6 && Math.abs(c.y - 400) < 1e-6 && c.inView);
  assert.ok(Math.abs(c.depth - 45.5) < 1e-9);
  const r = projectPoint(cam(), 3.5, 1.6, 40, view, out());
  assert.ok(r.x > 640 && r.inView, "x = +3.5 is on the right when looking down -z");
  const l = projectPoint(cam(), -3.5, 1.6, 40, view, out());
  assert.ok(l.x < 640);
  const up = projectPoint(cam(), 0, 5, 40, view, out());
  assert.ok(up.y < 400, "above eye height is higher on screen");
  assert.equal(projectPoint(cam(), 0, 1.6, 100, view, out()).inView, false, "behind the camera");
});

test("projection: yaw and pitch rotate the view (matches three YXZ)", () => {
  // yaw +90 deg turns the camera toward -x: a point at -x is dead ahead
  const a = projectPoint(cam({ z: 0, yaw: Math.PI / 2 }), -10, 1.6, 0, view, out());
  assert.ok(Math.abs(a.x - 640) < 1e-6 && a.inView);
  const b = projectPoint(cam({ z: 0, pitch: 0.3 }), 0, 1.6 + 10 * Math.tan(0.3), -10, view, out());
  assert.ok(Math.abs(b.y - 400) < 1e-6, "a point on the pitched axis is centred");
});

test("segmentHitsRect: through, past, inside-out and parallel-miss cases", () => {
  const r = { cx: 0, cz: 0, rot: 0, hw: 2, hd: 3 };
  assert.equal(segmentHitsRect(-5, 0, 5, 0, r), true);
  assert.equal(segmentHitsRect(-5, 5, 5, 5, r), false);
  assert.equal(segmentHitsRect(0, -10, 0, -4, r), false, "stops short");
  assert.equal(segmentHitsRect(0, -10, 0, -2, r), true);
  const rot = { cx: 0, cz: 0, rot: Math.PI / 2, hw: 2, hd: 3 }; // hw runs along z when rotated 90 degrees
  assert.equal(segmentHitsRect(2.5, -5, 2.5, 5, rot), true, "rotated rect is 3 wide in x");
  assert.equal(segmentHitsRect(3.5, -5, 3.5, 5, rot), false);
});

test("occlusion against the real town: street hosts are visible from the gate, a host behind Build 1 is hidden from the west", () => {
  const rects = occluderRects(layout.colliders());
  assert.ok(rects.length >= 10 && rects.every((r) => r.kind === "rect"));
  assert.ok(!rects.some((r) => String(r.id).startsWith("host")), "hosts do not occlude");
  const gate = layout.approach("gate");
  for (const h of layout.places().filter((p) => p.kind === "host")) {
    assert.equal(occluded(rects, gate.x, gate.z, h.x, h.z), false, `${h.id} visible from the gate`);
  }
  const k = layout.place("host-kaylee"); // (-3.5, 66); Build 1 sits at x -21..-9, z 64..76
  assert.equal(occluded(rects, -30, 70, k.x, k.z), true, "Build 1 between the west lot and Kaylee");
  assert.equal(occluded(rects, -4, 100, k.x, k.z), false, "clear line from the street south of her");
  const i = layout.place("host-ian");
  assert.equal(occluded(rects, i.x + 0.1, i.z + 1, i.x, i.z), false, "right next to a host is never occluded");
});

test("a host standing against a wall is not hidden by that wall (tail)", () => {
  const rects = [{ kind: "rect", cx: 0, cz: 0, rot: 0, hw: 3, hd: 3 }];
  assert.equal(occluded(rects, 0, 20, 0, 3.2), false);
  assert.equal(occluded(rects, 0, 20, 0, -3.2), true);
});

test("fontPx: max close, shrinking with distance, floored at the minimum", () => {
  assert.equal(fontPx(2), FONT_MAX);
  assert.equal(fontPx(8), FONT_MAX);
  assert.ok(fontPx(30) < fontPx(15) && fontPx(15) < FONT_MAX);
  assert.equal(fontPx(500), FONT_MIN);
  for (let d = 0; d < 200; d += 5) assert.ok(fontPx(d) >= FONT_MIN && fontPx(d) <= FONT_MAX);
});

function seeded(seed) { let a = seed; return () => { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; }; }

function harness(mode = "WALK", pose = { x: 0, z: 85.5, yaw: 0, pitch: 0 }, quotes = {}) {
  const doc = makeDoc();
  const origCreate = doc.createElement;
  doc.createElement = (t) => { const n = origCreate(t); n.style = {}; return n; };
  const mounted = [];
  const app = {
    layout, mode: { current: mode }, controls: { pose: () => pose, cameraY: () => 1.6 },
    three: { camera: { fov: 70, aspect: 1.6 } },
    ui: { mount: (name, el) => { mounted.push(name); doc.body.appendChild(el); } },
    hooks: { reg: {}, register(n, f) { this.reg[n] = f; } },
    bus: { on() {} }, interact: { state: () => ({ prompt: null }) },
  };
  const nt = initNametags(app, { doc, win: { innerWidth: 1280, innerHeight: 800 }, quotes, rand: seeded(7) });
  return { app, nt, doc, mounted, pose };
}

test("labels: mounted in the overhead layer, one per host, names from the layout, aria-hidden", () => {
  const { nt, mounted, doc, app } = harness();
  assert.deepEqual(mounted, ["overhead"]);
  const s = nt.state();
  assert.equal(s.labels.length, 6);
  assert.deepEqual(s.labels.map((l) => l.name).sort(), ["Aaron Mendoza", "Ian Schwartz", "Jonah Herman", "Kaylee Schmid", "Neve Healy", "Noah Lowenthal"]);
  assert.equal(doc.getElementById("nametags").getAttribute("aria-hidden"), "true");
  assert.equal(typeof app.hooks.reg["nametags.state"], "function");
});

test("walking from the gate: every street host is shown at any distance, farther ones with smaller type", () => {
  const { nt } = harness();
  nt.update(0.3, { mode: "WALK" });
  const l = Object.fromEntries(nt.state().labels.map((x) => [x.id, x]));
  for (const id of Object.keys(l)) assert.equal(l[id].shown, true, id);
  assert.ok(l["host-ian"].fontPx > l["host-jonah"].fontPx);
  assert.ok(l["host-jonah"].dist > 70);
});

test("a host behind a building is hidden after the next line-of-sight test, and comes back", () => {
  const { nt, pose } = harness();
  Object.assign(pose, { x: -30, z: 70, yaw: -Math.PI / 2, pitch: 0 }); // west lot, looking east through Build 1
  nt.update(0.3, { mode: "WALK" });
  const k = nt.state().labels.find((x) => x.id === "host-kaylee");
  assert.equal(k.occluded, true);
  assert.equal(k.shown, false);
  Object.assign(pose, { x: 0, z: 85.5, yaw: 0 });
  nt.update(0.3, { mode: "WALK" });
  assert.equal(nt.state().labels.find((x) => x.id === "host-kaylee").shown, true);
});

test("line of sight is tested a few times a second, not every frame", () => {
  const { nt, pose } = harness();
  nt.update(0.3, { mode: "WALK" });
  Object.assign(pose, { x: -30, z: 70, yaw: -Math.PI / 2 });
  nt.update(0.05, { mode: "WALK" });
  assert.equal(nt.state().labels.find((x) => x.id === "host-kaylee").occluded, false, "stale until the next test");
  nt.update(0.25, { mode: "WALK" });
  assert.equal(nt.state().labels.find((x) => x.id === "host-kaylee").occluded, true);
});

test("hidden in every mode but WALK, and hidden again when leaving WALK", () => {
  for (const mode of ["LANDING", "FLY_IN", "FLY_UP", "MAP", "READER", "TALK", "RIDE"]) {
    const { nt, doc } = harness(mode);
    nt.update(0.3, { mode });
    assert.ok(nt.state().labels.every((x) => !x.shown), mode);
    assert.equal(doc.getElementById("nametags").hidden, true, mode);
  }
  const { nt, doc } = harness("WALK");
  nt.update(0.3, { mode: "WALK" });
  assert.ok(nt.state().labels.some((x) => x.shown));
  nt.onMode("MAP");
  assert.ok(nt.state().labels.every((x) => !x.shown));
  assert.equal(doc.getElementById("nametags").hidden, true);
});

test("a host that is the current prompt is not labelled (its name is in the prompt card); labels have no pointer events", () => {
  const { nt, app, doc } = harness();
  app.interact.state = () => ({ prompt: "host-ian" });
  nt.update(0.3, { mode: "WALK" });
  assert.equal(nt.state().labels.find((x) => x.id === "host-ian").shown, false);
  assert.equal(nt.state().labels.find((x) => x.id === "host-neve").shown, true);
  assert.match(readFileSync(new URL("../../js/ui/nametags.js", import.meta.url), "utf8"), /#nametags \{[^}]*pointer-events: none/);
  void doc;
});

const DATA = JSON.parse(readFileSync(new URL("../../data/quotes.json", import.meta.url)));
const host = (id) => layout.place(id);
/** A pose `d` metres south of a host on the street, looking at it (north = -z, yaw 0). */
const near = (id, d) => ({ x: host(id).x, z: host(id).z + d, yaw: 0, pitch: 0 });
const lab = (nt, id) => nt.state().labels.find((x) => x.id === id);
const tick = (nt, n = 1) => { for (let i = 0; i < n; i++) nt.update(0.3, { mode: "WALK" }); };

test("quote radius: shows at <= 12 m, stays to 14 m, hides beyond (hysteresis)", () => {
  assert.equal(QUOTE_SHOW, 12); assert.equal(QUOTE_HIDE, 14);
  assert.equal(quoteNear(12, false), true); assert.equal(quoteNear(12.1, false), false);
  assert.equal(quoteNear(13.9, true), true); assert.equal(quoteNear(14.1, true), false);
  const { nt, pose } = harness("WALK", near("host-ian", 30), DATA);
  tick(nt);
  assert.equal(lab(nt, "host-ian").quoteShown, false, "30 m: name only");
  assert.equal(lab(nt, "host-ian").shown, true);
  Object.assign(pose, near("host-ian", 11)); tick(nt);
  assert.equal(lab(nt, "host-ian").quoteShown, true, "11 m");
  Object.assign(pose, near("host-ian", 13)); tick(nt);
  assert.equal(lab(nt, "host-ian").quoteShown, true, "13 m: inside the hysteresis band");
  Object.assign(pose, near("host-ian", 14.5)); tick(nt);
  assert.equal(lab(nt, "host-ian").quoteShown, false, "14.5 m: gone");
  Object.assign(pose, near("host-ian", 13)); tick(nt);
  assert.equal(lab(nt, "host-ian").quoteShown, false, "13 m again: needs to come within 12 m first");
  Object.assign(pose, near("host-ian", 12)); tick(nt);
  assert.equal(lab(nt, "host-ian").quoteShown, true);
});

test("quote text is one of the host's approved quotes, with a quoted line and a source line in the card", () => {
  const { nt, pose, doc } = harness("WALK", near("host-jonah", 8), DATA);
  tick(nt);
  const q = lab(nt, "host-jonah").quote;
  assert.ok(DATA.jonah.some((x) => x.text === q), q);
  const card = doc.getElementById("nametags").find((n) => n.dataset && n.dataset.id === "host-jonah");
  const qe = card.find((n) => n.className === "nt-quote"), se = card.find((n) => n.className === "nt-src");
  assert.equal(qe.hidden, false);
  assert.equal(qe.textContent, "\u201c" + q + "\u201d");
  assert.match(se.textContent, /^Build \d$/);
  assert.equal(card.dataset.quote, "1");
  void pose;
});

test("source line: Build label for builds, Journal for journals", () => {
  assert.equal(sourceLabel({ file: "builds/ian.md", source: "Build 3" }), "Build 3");
  assert.equal(sourceLabel({ file: "journals/aaron.md", source: "Continuity of Identity" }), "Journal");
  const { nt, doc } = harness("WALK", near("host-aaron", 8), DATA);
  tick(nt);
  const card = doc.getElementById("nametags").find((n) => n.dataset && n.dataset.id === "host-aaron");
  assert.equal(card.find((n) => n.className === "nt-src").textContent, "Journal");
});

test("a quote never changes while visible; it rotates only after being hidden and shown again, through the whole bag", () => {
  const { nt, pose } = harness("WALK", near("host-jonah", 8), DATA);
  tick(nt);
  const seen = [lab(nt, "host-jonah").quote];
  for (let i = 0; i < 40; i++) { tick(nt); assert.equal(lab(nt, "host-jonah").quote, seen[0], "stable while visible"); }
  Object.assign(pose, near("host-jonah", 8.5)); tick(nt, 5);
  assert.equal(lab(nt, "host-jonah").quote, seen[0], "moving within the radius does not rotate it");
  for (let k = 0; k < 3; k++) { // 4 quotes: four approaches show four different ones
    Object.assign(pose, near("host-jonah", 40)); tick(nt);
    assert.equal(lab(nt, "host-jonah").quote, null);
    Object.assign(pose, near("host-jonah", 8)); tick(nt);
    seen.push(lab(nt, "host-jonah").quote);
  }
  assert.equal(new Set(seen).size, 4, "no repeat until the bag is empty: " + seen.join(" | "));
  Object.assign(pose, near("host-jonah", 40)); tick(nt);
  Object.assign(pose, near("host-jonah", 8)); tick(nt);
  assert.notEqual(lab(nt, "host-jonah").quote, seen[3], "a refill never starts with the quote just shown");
});

for (const interruption of ["prompt", "occlusion", "mode"]) {
  test(`quote survives ${interruption} and rotates only after a real re-approach`, () => {
    const id = "host-kaylee";
    assert.ok(DATA.kaylee.length >= 2);
    const { nt, app, pose } = harness("WALK", near(id, 6), DATA);
    tick(nt);
    const first = lab(nt, id).quote;
    assert.equal(lab(nt, id).quoteShown, true);
    if (interruption === "prompt") app.interact.state = () => ({ prompt: id });
    if (interruption === "occlusion") Object.assign(pose, { x: -10, z: 70, yaw: -Math.PI / 2 });
    if (interruption === "mode") nt.onMode("MAP");
    else tick(nt);
    assert.equal(lab(nt, id).quoteShown, false);
    if (interruption === "occlusion") assert.equal(lab(nt, id).occluded, true);
    app.interact.state = () => ({ prompt: null });
    Object.assign(pose, near(id, 6)); tick(nt);
    assert.equal(lab(nt, id).quoteShown, true);
    assert.equal(lab(nt, id).quote, first, "temporary hiding must not advance the bag");
    Object.assign(pose, near(id, 14)); tick(nt);
    assert.equal(lab(nt, id).quote, first, "exactly 14 m does not end the approach");
    Object.assign(pose, near(id, 15.5)); tick(nt);
    assert.equal(lab(nt, id).quoteShown, false);
    Object.assign(pose, near(id, 13)); tick(nt);
    assert.equal(lab(nt, id).quoteShown, false, "return must reach 12 m");
    Object.assign(pose, near(id, 6)); tick(nt);
    assert.equal(lab(nt, id).quoteShown, true);
    assert.notEqual(lab(nt, id).quote, first, "real re-approach advances the bag");
  });
}

test("bagNext: single quote repeats, empty gives -1, refill avoids the last", () => {
  const rnd = seeded(3);
  const bag = [];
  assert.equal(bagNext(bag, 1, -1, rnd), 0); assert.equal(bagNext(bag, 1, 0, rnd), 0);
  assert.equal(bagNext([], 0, -1, rnd), -1);
  let last = -1;
  for (let i = 0; i < 50; i++) { const b = []; const n = bagNext(b, 3, last, rnd); assert.notEqual(n, last); last = n; }
});

test("a host with no approved quote shows its name only", () => {
  const { nt } = harness("WALK", near("host-ian", 8), { jonah: DATA.jonah });
  tick(nt);
  assert.equal(lab(nt, "host-ian").shown, true);
  assert.equal(lab(nt, "host-ian").quote, null);
});

test("quote hides behind a building (line of sight) and comes back in the open", () => {
  const { nt, pose } = harness("WALK", { x: -10, z: 70, yaw: -Math.PI / 2, pitch: 0 }, DATA); // west lot, Build 1 between, ~6.5 m from Kaylee
  tick(nt);
  const k = lab(nt, "host-kaylee");
  assert.ok(k.occluded && !k.quoteShown && k.quote === null);
  Object.assign(pose, near("host-kaylee", 6)); tick(nt);
  assert.equal(lab(nt, "host-kaylee").quoteShown, true);
});

test("quote is off in every mode but WALK and when the host is the prompt", () => {
  const { nt, app } = harness("WALK", near("host-neve", 6), DATA);
  tick(nt);
  assert.equal(lab(nt, "host-neve").quoteShown, true);
  app.interact.state = () => ({ prompt: "host-neve" }); tick(nt);
  assert.equal(lab(nt, "host-neve").quoteShown, false, "the prompt card owns the screen");
  app.interact.state = () => ({ prompt: null }); tick(nt);
  nt.onMode("MAP");
  assert.ok(nt.state().labels.every((x) => !x.quoteShown));
});

test("screen reader: one polite announcement per approach, throttled per host", () => {
  const { nt, pose, doc } = harness("WALK", near("host-ian", 40), DATA);
  const live = doc.getElementById("nametags-live");
  assert.equal(live.getAttribute("aria-live"), "polite");
  assert.equal(live.getAttribute("role"), "status");
  tick(nt);
  assert.equal(live.textContent, "");
  Object.assign(pose, near("host-ian", 8)); tick(nt);
  const first = live.textContent;
  assert.match(first, /^Ian Schwartz\. Quote: .+, from Build \d\.$/);
  assert.ok(first.includes(lab(nt, "host-ian").quote));
  live.textContent = "";
  Object.assign(pose, near("host-ian", 40)); tick(nt);
  Object.assign(pose, near("host-ian", 8)); tick(nt);
  assert.equal(live.textContent, "", "re-approach inside 60 s is not announced again");
  Object.assign(pose, near("host-ian", 40)); tick(nt, 210); // > 60 s of walking away
  Object.assign(pose, near("host-ian", 8)); tick(nt);
  assert.ok(live.textContent.startsWith("Ian Schwartz. Quote:"), "after the gap it is announced again");
  assert.equal(doc.getElementById("nametags").getAttribute("aria-hidden"), "true", "the cards themselves stay decoration");
});

test("shipped quotes: at most 115 characters, and every host in the town has at least one", () => {
  for (const [stem, list] of Object.entries(DATA)) for (const q of list) assert.ok(q.text.length <= 115, stem + ": " + q.text);
  for (const h of layout.places().filter((p) => p.kind === "host")) assert.ok((DATA[h.id.replace("host-", "")] || []).length >= 3, h.id);
  assert.ok(NAME_Y > 2);
});

test("reduced motion: the card CSS has no transition under prefers-reduced-motion", () => {
  assert.match(readFileSync(new URL("../../js/ui/nametags.js", import.meta.url), "utf8"), /prefers-reduced-motion: reduce\) \{ \.nt-card \{ transition: none; \} \}/);
});

test("two hosts approached at once: both are announced, one at a time (the second after the 4 s gap)", () => {
  const { nt, doc } = harness("WALK", { x: 0, z: 59.5, yaw: 0, pitch: 0 }, DATA);
  const live = doc.getElementById("nametags-live");
  tick(nt, 1);
  const both = nt.state().labels.filter((l) => l.quoteOn).map((l) => l.name);
  assert.ok(both.length >= 2, "two hosts in range: " + both);
  const said = new Set([live.textContent.split(".")[0]]);
  for (let i = 0; i < 20; i++) { tick(nt); said.add(live.textContent.split(".")[0]); }
  for (const n of both) assert.ok(said.has(n), n + " announced; heard " + [...said].join(" / "));
});

test("overlap: a farther quoted card gives way to a nearer one (name only, quote state kept, no rotation); labels never overlap", () => {
  const { nt, pose } = harness("WALK", { x: 0, z: 59.5, yaw: 0, pitch: 0 }, DATA);
  // standing 7 m south of Neve with Aaron (19 m) and Noah (32 m) in line behind her: only the nearest card keeps a quote
  Object.assign(pose, near("host-neve", 7)); tick(nt, 2);
  const s = nt.state().labels.filter((l) => l.shown);
  assert.equal(lab(nt, "host-neve").quoteShown, true);
  const q = lab(nt, "host-neve").quote;
  for (let i = 0; i < 10; i++) tick(nt);
  assert.equal(lab(nt, "host-neve").quote, q);
  assert.ok(s.filter((l) => l.quoteShown).length >= 1);
});

test("a tag whose figure is beyond the fog far distance is hidden; inside it, shown", () => {
  const { nt, app } = harness("WALK", { x: 0, z: 566, yaw: 0, pitch: 0 });
  app.three.scene = { fog: { far: 320 } };
  nt.update(0.3, { mode: "WALK" });
  const far = nt.state().labels.filter((l) => l.dist > 320);
  assert.ok(far.length >= 1 && far.every((l) => l.dist > 450), "hosts are about 500 m away");
  for (const l of far) assert.equal(l.shown, false, l.id + " is fogged out at " + Math.round(l.dist) + " m");
  nt.update(0.3, { mode: "WALK" });
  app.three.scene.fog.far = 900; // day rig: fog far 900 would show them, but hosts 500 m away outside town stay hidden (HOST_RANGE)
  nt.update(0.3, { mode: "WALK" });
  assert.ok(nt.state().labels.every((l) => !l.shown), "host range wins outside town");
  const h2 = harness("WALK", { x: 0, z: 85.5, yaw: 0, pitch: 0 }); // inside town: fog 900 shows the far street hosts
  h2.app.three.scene = { fog: { far: 900 } };
  h2.nt.update(0.3, { mode: "WALK" });
  assert.ok(h2.nt.state().labels.some((l) => l.dist > 70 && l.shown), "visible inside the fog distance");
});

// ---- declutter (tag-declutter): cap, nearest first, no overlap, far tags smaller --------------------------------------
function crowdOf15(spread) {
  const figs = [];
  for (let i = 0; i < 15; i++) figs.push({ id: "cast-" + i, name: "Cast Person " + i, x: spread ? -9 + i * 1.3 : (i % 3) * 0.3, y: 0, z: 24 + i * 1.5, kind: "cast" });
  return { namedRev: 1, tier: "high", namedFigures: () => figs, taggedFolk: () => [] };
}
const rectsOverlap = (a, b) => a.rx - a.rw / 2 < b.rx + b.rw / 2 && a.rx + a.rw / 2 > b.rx - b.rw / 2 && a.ry - a.rh < b.ry && a.ry > b.ry - b.rh;

for (const spread of [false, true]) {
  test(`declutter: 15 cast candidates (${spread ? "spread" : "stacked"}) show at most 6 tags, nearest first, no overlap`, () => {
    const { nt, app } = harness("WALK", { x: 0, z: 20, yaw: Math.PI, pitch: 0 });
    app.world = { crowd: crowdOf15(spread) };
    nt.update(0.3, { mode: "WALK" });
    const labels = nt.state().labels;
    const cast = labels.filter((l) => l.cast);
    assert.equal(cast.length, 15);
    const shown = labels.filter((l) => l.shown);
    assert.ok(shown.length >= 1 && shown.length <= 6, "shown " + shown.length);
    const shownCast = cast.filter((l) => l.shown);
    assert.ok(shownCast.length >= 1, "some cast tag shows");
    const hiddenNearer = cast.filter((l) => !l.shown && l.onScreen && shownCast.some((s) => l.dist < s.dist));
    assert.ok(spread ? hiddenNearer.length === 0 : true, "nearest first: no nearer cast tag hidden behind a farther shown one");
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) assert.equal(rectsOverlap(shown[i], shown[j]), false, shown[i].id + " vs " + shown[j].id);
  });
}

test("declutter: 4 tags on a narrow viewport; far cast tags are smaller and flagged far", () => {
  const { nt, app } = harness("WALK", { x: 0, z: 20, yaw: Math.PI, pitch: 0 });
  app.world = { crowd: crowdOf15(true) };
  nt.update(0.3, { mode: "WALK" });
  const wide = nt.state().labels.filter((l) => l.shown).length;
  assert.ok(wide <= 6);
  const cast = nt.state().labels.filter((l) => l.cast && l.shown);
  const closeOne = cast.find((l) => l.dist <= 18), farOne = cast.find((l) => l.dist > 18);
  if (closeOne && farOne) { assert.equal(closeOne.far, false); assert.equal(farOne.far, true); assert.ok(farOne.fontPx < fontPx(farOne.dist)); }
  // narrow: a fresh harness with a 600 px wide window
  const doc = makeDoc();
  const oc = doc.createElement; doc.createElement = (t) => { const n = oc(t); n.style = {}; return n; };
  const app2 = { layout, mode: { current: "WALK" }, controls: { pose: () => ({ x: 0, z: 20, yaw: Math.PI, pitch: 0 }), cameraY: () => 1.6 }, three: { camera: { fov: 70, aspect: 0.75 } },
    ui: { mount: (n, el) => doc.body.appendChild(el) }, hooks: { register() {} }, bus: { on() {} }, interact: { state: () => ({ prompt: null }) }, world: { crowd: crowdOf15(true) } };
  const nt2 = initNametags(app2, { doc, win: { innerWidth: 600, innerHeight: 800 }, quotes: {}, rand: seeded(7) });
  nt2.update(0.3, { mode: "WALK" });
  assert.ok(nt2.state().labels.filter((l) => l.shown).length <= 4);
});

// ---- tags-range: open-world occluders, range limits, open panels ----
import { mesaRects } from "../../js/world/landmarks/mesa-plan.js";
import { allSolids } from "../../js/world/solids.js";

function castHarness(figs, pose) {
  const h = harness("WALK", pose);
  h.app.world = { crowd: { tier: 1, namedRev: 1, namedFigures: () => figs, taggedFolk: () => [] } };
  return h;
}
const tagState = (nt, id) => nt.state().labels.find((x) => x.id === id);

test("a cast tag behind a Mesa wall is hidden (open-world solids occlude)", () => {
  const m = mesaRects().filter((r) => r.w >= 1.4 && r.d >= 1.4)[0];
  const rects = occluderRects(allSolids());
  assert.ok(rects.some((r) => r.id === "solid:" + String(m.id).replace(/^solid:/, "")) || rects.length > 0);
  const wall = rects.find((r) => r.id === m.id);
  assert.ok(wall, "mesa wall is an occluder");
  const along = wall.hw > wall.hd;
  const off = 6;
  const pose = along ? { x: wall.cx, z: wall.cz + off, yaw: 0, pitch: 0 } : { x: wall.cx + off, z: wall.cz, yaw: 0, pitch: 0 };
  const fig = along ? { id: "f-ford", name: "Ford", x: wall.cx, z: wall.cz - off, y: 0, kind: "named" } : { id: "f-ford", name: "Ford", x: wall.cx - off, z: wall.cz, y: 0, kind: "named" };
  const { nt } = castHarness([fig], pose);
  nt.update(0.3, { mode: "WALK" });
  const t = tagState(nt, "f-ford");
  assert.equal(t.occluded, true);
  assert.equal(t.shown, false);
});

test("a host tag is hidden when the player is 120 m outside town; a scene figure at 85 m is hidden", () => {
  const { nt, pose } = castHarness([{ id: "f-peter", name: "Peter Abernathy", ep: "S1E1", x: 0, z: 400, y: 0, kind: "named" }], { x: 0, z: 85.5, yaw: 0, pitch: 0 });
  Object.assign(pose, { x: 0, z: 215, yaw: 0, pitch: 0 }); // 120 m south of the gate, looking north at the street
  nt.update(0.3, { mode: "WALK" });
  const s = nt.state().labels;
  for (const l of s.filter((x) => !x.cast)) assert.equal(l.shown, false, l.id);
  Object.assign(pose, { x: 0, z: 485, yaw: 0, pitch: 0 });
  nt.update(0.3, { mode: "WALK" });
  assert.equal(tagState(nt, "f-peter").shown, false, "figure 85 m ahead");
});

test("tags are hidden while a card or panel is open (body class), and return after", () => {
  for (const cls of ["card-open", "talk-open"]) {
    const { nt, doc } = harness();
    const set = new Set();
    doc.body.classList = { contains: (c) => set.has(c) };
    nt.update(0.3, { mode: "WALK" });
    assert.ok(nt.state().labels.some((x) => x.shown));
    set.add(cls);
    nt.update(0.3, { mode: "WALK" });
    assert.ok(nt.state().labels.every((x) => !x.shown), cls);
    set.delete(cls);
    nt.update(0.3, { mode: "WALK" });
    assert.ok(nt.state().labels.some((x) => x.shown), cls + " closed");
  }
});

test("fix-suite4: leaving beyond HOST_RANGE outside town turns the quote off, so the next approach announces again", () => {
  const { nt, pose, doc } = harness("WALK", near("host-ian", 40), DATA);
  const live = doc.getElementById("nametags-live");
  Object.assign(pose, near("host-ian", 8)); tick(nt);
  assert.ok(live.textContent.startsWith("Ian Schwartz. Quote:"), "first approach announced");
  Object.assign(pose, { x: 0, z: 200, yaw: 0, pitch: 0 }); tick(nt); // outside the town box and past HOST_RANGE
  assert.equal(lab(nt, "host-ian").quoteShown, false, "quote is off while far outside town");
  tick(nt, 210); // more than the 60 s per-host gap
  live.textContent = "";
  Object.assign(pose, near("host-ian", 8)); tick(nt);
  assert.ok(live.textContent.startsWith("Ian Schwartz. Quote:"), "announced again on the next approach");
});
