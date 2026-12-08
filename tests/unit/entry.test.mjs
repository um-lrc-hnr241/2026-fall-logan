import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cardStrings } from "../../js/ui/entry.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));

test("card title is the team name from town.json (top-level team), the gate label only as a fallback", () => {
  assert.equal(cardStrings(town, false).title, town.team);
  const gate = town.places.find((p) => p.id === "gate");
  assert.equal(cardStrings({ places: town.places }, false).title, gate.label);
});

test("card words are the short factual labels, and flip to 'Sound off' when muted", () => {
  assert.equal(cardStrings(town, false).button, "Enter the town");
  assert.equal(cardStrings(town, false).note, "Sound on · click anywhere or press Enter");
  assert.equal(cardStrings(town, true).note, "Sound off");
});

test("missing or odd town data never throws and invents no title", () => {
  assert.equal(cardStrings(null, false).title, "");
  assert.equal(cardStrings({}, false).title, "");
  assert.equal(cardStrings({ places: [{ id: "build-1", label: "BUILD 1" }] }, false).title, "");
});

test("cover has no course caption line", () => {
  assert.equal(cardStrings(town, false).caption, undefined);
});

test("landing camera is the low street pose: eye in the street at ground level, looking north up it, still (no drift)", async () => {
  const { landingCam, LANDING } = await import("../../js/map/table.js");
  const c = landingCam({ cx: 0, cz: 0, r: 60 }, 300, 0.5, 16 / 9);
  assert.ok(c.pos.y < 4 && Math.abs(c.pos.x) < 6 && c.pos.z > 60, `eye ${c.pos.x},${c.pos.y},${c.pos.z}`);
  assert.ok(c.target.z < 20, "aims north up the street");
  assert.equal(LANDING.drift, 0);
  assert.equal(landingCam({ cx: 0, cz: 0, r: 60 }, 300, 0.5).pos.x, c.pos.x, "azimuth does not move the camera");
});
