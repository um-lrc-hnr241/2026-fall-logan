import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { buildPlaces, createRegistry, pickPlace, angleTo, displaySub, PROMPT_RADIUS } from "../../js/interact/places.js";
import { promptModel, createPrompter } from "../../js/interact/prompt.js";
import { comingTown } from "./coming-fixture.mjs";
import { STR } from "../../js/interact/strings.js";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url)));
const layout = createLayout(town);
const places = buildPlaces(layout);
const byId = (id) => places.find((p) => p.id === id);
const comingLayout = createLayout(comingTown(town));
const comingPlaces = buildPlaces(comingLayout);
const comingById = (id) => comingPlaces.find((p) => p.id === id);

test("registry: one record per town.json place with layout approach, href, status, counted only for open buildings", () => {
  assert.equal(places.length, town.places.length);
  for (const tp of town.places) {
    const p = byId(tp.id);
    assert.equal(p.label, tp.label);
    assert.equal(p.href, tp.href);
    assert.equal(p.status, tp.status);
    assert.deepEqual(p.approach, layout.approach(tp.id));
    assert.equal(p.radius, PROMPT_RADIUS);
    assert.equal(p.counted, tp.kind === "building" && tp.status === "open");
  }
  assert.equal(byId("build-8").counted, true, "build 8 is posted now");
  assert.equal(comingById("build-8").counted, false, "a coming build is not counted");
  assert.equal(byId("host-kaylee").counted, false);
  const reg = createRegistry(layout, { targets: [{ userData: { placeId: "build-3" } }] });
  assert.equal(reg.counted().length, places.filter((p) => p.counted).length);
  assert.ok(reg.proxyFor("build-3"));
  assert.equal(reg.proxyFor("build-1"), null);
  assert.equal(reg.get("nope"), null);
});

test("angleTo: straight ahead 0, behind 180, yaw convention (yaw 0 looks -z)", () => {
  assert.ok(Math.abs(angleTo({ x: 0, z: 0, yaw: 0 }, 0, -5)) < 1e-6);
  assert.ok(Math.abs(angleTo({ x: 0, z: 0, yaw: 0 }, 0, 5) - 180) < 1e-6);
  assert.ok(Math.abs(angleTo({ x: 0, z: 0, yaw: Math.PI / 2 }, -5, 0)) < 1e-6);
});

test("proximity: at a building's approach pose facing it, that building is picked", () => {
  for (const id of ["build-1", "build-3", "build-4", "dreams", "cornerstone"]) {
    const hit = pickPlace(places, layout.approach(id));
    assert.equal(hit && hit.place.id, id);
  }
});

test("proximity: facing away shows nothing; too far shows nothing", () => {
  const a = layout.approach("build-3");
  assert.equal(pickPlace(places, { ...a, yaw: a.yaw + Math.PI }), null);
  assert.equal(pickPlace(places, { x: 0, z: 30, yaw: 0 }), null, "mid-street, nothing within 4 m of an approach");
  const far = { x: a.x + Math.sin(a.yaw) * 20, z: a.z + Math.cos(a.yaw) * 20, yaw: a.yaw + Math.PI };
  assert.equal(pickPlace(places, far), null);
});

test("proximity: hosts are picked from their approach; coming places are candidates too (the prompt says so)", () => {
  assert.equal(pickPlace(places, layout.approach("host-kaylee")).place.id, "host-kaylee");
  assert.equal(pickPlace(comingPlaces, comingLayout.approach("build-8")).place.id, "build-8");
});

test("proximity: hysteresis keeps the current place out to 5 m / 45 degrees, a new one needs 4 m / 35", () => {
  const a = layout.approach("build-3");
  const back = (m) => ({ x: a.x - Math.sin(a.yaw) * m, z: a.z - Math.cos(a.yaw) * m, yaw: a.yaw }); // walk away from the door
  const at45 = pickPlace(places, back(4.5));
  assert.equal(at45, null, "not a fresh candidate beyond 4 m");
  assert.equal(pickPlace(places, back(4.5), "build-3").place.id, "build-3", "but kept once selected");
  assert.equal(pickPlace(places, back(5.5), "build-3"), null, "dropped beyond 5 m");
});

test("proximity: between two places the one being faced wins", () => {
  const a = { id: "a", x: 0, z: -3, approach: { x: 0, z: 0, yaw: 0 }, radius: 4 };
  const b = { id: "b", x: 3, z: 0, approach: { x: 0, z: 0, yaw: 0 }, radius: 4 };
  assert.equal(pickPlace([a, b], { x: 0, z: 0, yaw: 0 }).place.id, "a");
  assert.equal(pickPlace([a, b], { x: 0, z: 0, yaw: -Math.PI / 2 }).place.id, "b");
});

test("prompt text is sourced from town.json labels and the factual strings only", () => {
  const b3 = promptModel(byId("build-3"));
  assert.equal(b3.text, `E · Read ${town.places.find((p) => p.id === "build-3").label}`);
  assert.equal(b3.text, STR.keyRead("BUILD 3"));
  assert.equal(b3.key, "E");
  assert.equal(b3.sub, "The Hotel");
  const host = promptModel(byId("host-kaylee"));
  assert.equal(host.text, "E · Open page");
  assert.equal(host.label, "Kaylee Schmid");
  assert.equal(host.sub, null, "host sub lines (show character names) are not shown");
  assert.equal(displaySub(byId("host-ian")), null);
  const open8 = promptModel(byId("build-8"));
  assert.equal(open8.coming, false);
  assert.equal(open8.key, "E");
  const c = promptModel(comingById("build-8"));
  assert.equal(c.coming, true);
  assert.equal(c.key, null);
  assert.equal(c.action, "Opens when it is posted");
  assert.ok(c.text.startsWith("BUILD 8"));
});

test("prompter: shows on approach, reports changes once, clears when disabled or away, reset()", () => {
  const shown = [];
  let pose = { x: 0, z: 30, yaw: 0 };
  let on = true;
  const p = createPrompter({ places, pose: () => pose, enabled: () => on, show: (m) => shown.push(m && m.id) });
  p.update();
  assert.deepEqual(shown, []);
  pose = layout.approach("build-3");
  p.update(); p.update();
  assert.deepEqual(shown, ["build-3"]);
  assert.equal(p.current().id, "build-3");
  on = false;
  p.update();
  assert.deepEqual(shown, ["build-3", null]);
  on = true; p.update(); p.reset();
  assert.equal(p.current(), null);
});

test("every string in strings.js has a matching factual-ui entry in tools/ui_strings.py", () => {
  const py = readFileSync(new URL("../../tools/ui_strings.py", import.meta.url), "utf8");
  const wanted = [STR.keyRead("{label}"), STR.keyOpen, STR.coming, STR.comingToast("{label}"), STR.close, STR.openAsPage, STR.esc, STR.locHint];
  for (const w of wanted) assert.ok(py.includes(`("${w}", "factual-ui")`), `ui_strings.py lacks: ${w}`);
});
