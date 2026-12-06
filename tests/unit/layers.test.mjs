// P3-02: the z-order table of master 3.3 (js/ui/layers.js) and app.ui.mount.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Z, createLayers } from "../../js/ui/layers.js";

const src = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

// master 3.3, real z values (R9 corrected)
const TABLE = { skip: 100, soundDock: 95, reader: 90, entry: 60, modeFade: 55, dialogue: 54, prompt: 52, slowNote: 50, landmarkCard: 48, rideHud: 47, overhead: 45, compass: 41, hud: 40, walkFade: 40 };

test("Z matches the master 3.3 table exactly, and is frozen", () => {
  assert.deepEqual({ ...Z }, TABLE);
  assert.ok(Object.isFrozen(Z));
});

test("the order is the one the plan states: dialogue above prompt above slow note above card above ride HUD above overhead above compass above HUD", () => {
  const order = ["skip", "soundDock", "reader", "entry", "modeFade", "dialogue", "prompt", "slowNote", "landmarkCard", "rideHud", "overhead", "compass", "hud"];
  for (let i = 1; i < order.length; i++) assert.ok(Z[order[i - 1]] > Z[order[i]], `${order[i - 1]} above ${order[i]}`);
  assert.equal(Z.walkFade, Z.hud);
  assert.ok(Z.modeFade > Z.dialogue && Z.modeFade < Z.entry, "the fade covers every in-world layer but not the entry card");
});

test("existing layers still carry the z the table says (their own files are the source of truth)", () => {
  const z = (text, re) => { const m = re.exec(text); assert.ok(m, String(re)); return Number(m[1]); };
  assert.equal(z(src("index.html"), /#skip \{[^}]*z-index: (\d+)/), Z.skip);
  assert.equal(z(src("js/ui/sound-dock.js"), /\.sound-dock \{[^}]*z-index: (\d+)/), Z.soundDock);
  assert.equal(z(src("js/interact/reader.js"), /\.reader \{[^}]*z-index: (\d+)/), Z.reader);
  assert.equal(z(src("js/ui/entry.js"), /\.entry-card \{[^}]*z-index: (\d+)/), Z.entry);
  assert.equal(z(src("js/mode.js"), /z-index:(\d+)/), Z.modeFade);
  assert.equal(z(src("js/main.js"), /z-index:(\d+);padding/), Z.slowNote);
  assert.equal(z(src("js/ui/hud.js"), /#hud \{[^}]*z-index: (\d+)/), Z.hud);
  assert.equal(z(src("js/controls/marker.js"), /z-index:(\d+);/), Z.walkFade);
});

function fakeEl() {
  return { style: {}, dataset: {}, parentNode: null };
}
function fakeDoc() {
  const body = { children: [], appendChild(e) { if (e.parentNode) e.parentNode.removeChild(e); this.children.push(e); e.parentNode = this; }, removeChild(e) { this.children.splice(this.children.indexOf(e), 1); e.parentNode = null; } };
  return { body };
}

test("mount: z defaults to the table, opts.z overrides, the element is attached once and unmount removes it", () => {
  const doc = fakeDoc(), ui = createLayers(doc);
  const a = fakeEl(), b = fakeEl();
  assert.equal(ui.mount("dialogue", a), a);
  assert.equal(a.style.zIndex, "54");
  assert.equal(a.dataset.layer, "dialogue");
  assert.equal(a.parentNode, doc.body);
  ui.mount("custom", b, { z: 77 });
  assert.equal(b.style.zIndex, "77");
  assert.equal(ui.get("dialogue"), a);
  assert.throws(() => ui.mount("dialogue", fakeEl()), /already mounted/);
  assert.throws(() => ui.mount("nope", fakeEl()), /no z/);
  assert.equal(ui.unmount("dialogue"), true);
  assert.equal(a.parentNode, null);
  assert.equal(ui.unmount("dialogue"), false);
  assert.equal(ui.get("dialogue"), null);
  ui.mount("dialogue", fakeEl()); // can be mounted again after unmount
});

test("initInteract puts app.ui on the app when there is a document", async () => {
  const src2 = src("js/interact/places.js");
  assert.ok(/app\.ui = createLayers\(doc\)/.test(src2));
});
