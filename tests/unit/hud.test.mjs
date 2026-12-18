import test from "node:test";
import assert from "node:assert/strict";
import { initHud } from "../../js/ui/hud.js";
import { promptModel } from "../../js/interact/prompt.js";
import { buildPlaces } from "../../js/interact/places.js";
import { createLayout } from "../../js/world/layout.js";
import { readFileSync } from "node:fs";
import { comingTown } from "./coming-fixture.mjs";
import { makeDoc, makeWin } from "./interact-fakedom.mjs";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const places = buildPlaces(createLayout(town));
const model = (id) => promptModel(places.find((p) => p.id === id));
const comingPlaces = buildPlaces(createLayout(comingTown(town)));
const mk = (mode = "WALK", progress = { loop: 2, visited: 3, total: 8 }) => {
  const doc = makeDoc(), win = makeWin();
  const app = { mode: { current: mode }, interact: { progress: () => progress }, bus: { on() {} } };
  return { doc, win, app, hud: initHud(app, { doc, win }) };
};
const text = (doc, id) => doc.getElementById(id).textContent;

test("initHud works with no DOM (contract tests) and exposes the slots", () => {
  const h = initHud({ mode: null });
  assert.equal(typeof h.setPrompt, "function");
  assert.equal(typeof h.toast, "function");
  h.setPrompt({ id: "x" });
  assert.equal(h.prompt.id, "x");
});

test("prompt slot: building shows 'E · Read <label>' and its sub line, from the model only", () => {
  const { doc, hud } = mk();
  hud.setPrompt(model("build-3"));
  const card = doc.getElementById("hud-prompt");
  assert.equal(card.hidden, false);
  assert.equal(card.dataset.placeId, "build-3");
  assert.equal(card.textContent, "E · Read BUILD 3The Hotel");
  hud.setPrompt(null);
  assert.equal(card.hidden, true);
  assert.equal(card.textContent, "");
});

test("prompt slot: host shows its name and 'E · Open page'; coming place shows the factual line and no key", () => {
  const { doc, hud } = mk();
  hud.setPrompt(model("host-kaylee"));
  assert.equal(text(doc, "hud-prompt"), "Kaylee SchmidE · Open page");
  hud.setPrompt(promptModel(comingPlaces.find((p) => p.id === "build-8")));
  const card = doc.getElementById("hud-prompt");
  assert.ok(card.textContent.includes("Opens when it is posted"));
  assert.ok(!card.textContent.includes("E ·"));
  assert.ok("coming" in card.dataset);
});

test("Locations button replaces the loop counter: no Loop text, opens app.locations on click", () => {
  const doc = makeDoc(), win = makeWin();
  let opened = 0;
  const app = { mode: { current: "WALK" }, interact: { progress: () => ({ loop: 2, visited: 3, total: 8 }) }, bus: { on() {} }, locations: { open: () => { opened++; } } };
  initHud(app, { doc, win });
  const b = doc.getElementById("locations-btn");
  assert.equal(b.hidden, false);
  assert.ok(!/loop/i.test(b.innerHTML || b.textContent || ""));
  b.dispatch("click");
  assert.equal(opened, 1);
});

test("Locations button and prompt hide on the landing card and the prompt clears when leaving WALK", () => {
  const { doc, hud } = mk("LANDING");
  assert.equal(doc.getElementById("locations-btn").hidden, true);
  hud.onMode("WALK");
  assert.equal(doc.getElementById("locations-btn").hidden, false);
  hud.setPrompt(model("build-3"));
  hud.onMode("READER");
  assert.equal(doc.getElementById("hud-prompt").hidden, true);
});

test("toast: role=status, shows the text, hides after the timeout, a new toast replaces the old", () => {
  const { doc, win, hud } = mk();
  const t = doc.getElementById("hud-toast");
  assert.equal(t.getAttribute("role"), "status");
  assert.equal(t.hidden, true);
  hud.toast("Mouse released. Drag to look, click to walk.");
  assert.equal(t.hidden, false);
  assert.equal(t.textContent, "Mouse released. Drag to look, click to walk.");
  hud.toast("second", 500);
  assert.equal(t.textContent, "second");
  win.timers.at(-1).fn();
  assert.equal(t.hidden, true);
  hud.toast("");
  assert.equal(t.hidden, true, "empty text shows nothing");
});

test("the HUD never takes the Skip link's place: no element in the HUD is positioned top-left, root ignores pointer events", () => {
  const css = readFileSync(new URL("../../js/ui/hud.js", import.meta.url), "utf8");
  assert.ok(/#hud \{[^}]*pointer-events: none/.test(css));
  assert.ok(/#hud \{[^}]*z-index: 40/.test(css), "below #skip (z-index 100)");
  assert.ok(/\.hud-toast \{[^}]*top: 4\.2rem/.test(css), "toast sits under the header strip that holds Skip");
  assert.ok(!/left: 0|top: 0/.test(css.split("export function")[0].replace(/inset: 0/, "")), "nothing pinned to the top-left corner");
});
