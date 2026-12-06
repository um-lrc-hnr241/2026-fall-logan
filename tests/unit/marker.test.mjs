import test from "node:test";
import assert from "node:assert/strict";
import { createMarkerState, createMarker, createFadeOverlay, MARKER_FADE_SECONDS, MARKER_COLOR } from "../../js/controls/marker.js";

test("marker state: show -> active full alpha; arrive fades to hidden in about 0.7 s", () => {
  const m = createMarkerState();
  assert.equal(m.visible, false);
  m.show(3, 4);
  m.update(0.1);
  assert.ok(m.visible && m.alpha === 1 && m.x === 3 && m.z === 4);
  m.arrive();
  m.update(MARKER_FADE_SECONDS / 2);
  assert.ok(m.alpha > 0.4 && m.alpha < 0.6);
  m.update(MARKER_FADE_SECONDS);
  assert.ok(!m.visible && m.alpha === 0);
});

test("marker state: cancel fades too; a new show restarts; shake offsets x then settles", () => {
  const m = createMarkerState();
  m.show(0, 0); m.cancel(); m.update(0.2);
  assert.ok(m.alpha < 1);
  m.show(1, 1);
  assert.equal(m.alpha, 1);
  m.shake(); m.update(0.05);
  assert.notEqual(m.offsetX, 0);
  m.update(0.5);
  assert.equal(m.offsetX, 0);
});

test("marker mesh: pale gold ring flat on the ground, hidden until shown, removed on dispose", () => {
  const scene = { children: [], add(o) { this.children.push(o); }, remove(o) { this.children = this.children.filter((c) => c !== o); } };
  const mk = createMarker(scene);
  const ring = scene.children[0];
  assert.equal(ring.visible, false);
  mk.show(5, -7);
  assert.ok(ring.visible);
  assert.equal(ring.position.x, 5); assert.equal(ring.position.z, -7);
  assert.equal(ring.material.color.getHex(), MARKER_COLOR);
  mk.arrive(); mk.update(2);
  assert.equal(ring.visible, false);
  mk.dispose();
  assert.equal(scene.children.length, 0);
});

test("fade overlay: no doc is a no-op; with a doc it sets opacity", () => {
  createFadeOverlay(null).set(1);
  const el = { style: {}, setAttribute() {} };
  const doc = { createElement: () => el, body: { appendChild() {} } };
  const f = createFadeOverlay(doc);
  f.set(0.5);
  assert.equal(el.style.opacity, "0.5");
});
