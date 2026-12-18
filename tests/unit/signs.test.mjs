import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLayout } from "../../js/world/layout.js";
import { signLines, collectSigns, layoutAtlas, drawSign, drawAtlas, fitMount, signGeometry, extraSigns, createSigns, CELL, ATLAS, GUTTER } from "../../js/style/signs.js";
import { makeBuilding } from "../../js/world/buildings.js";
import { PAL } from "../../js/style/materials.js";
import { comingTown } from "./coming-fixture.mjs";

const town = JSON.parse(readFileSync(new URL("../../data/town.json", import.meta.url), "utf8"));
const L = createLayout(town);
const LC = createLayout(comingTown(town)); // build 8 back in its unposted shape

/** Recording 2D context: remembers fillText strings and fillStyle at each call; measureText is 0.5 em per char. */
function fakeCtx() {
  const calls = { text: [], fills: [] };
  const ctx = {
    font: "", fillStyle: "", strokeStyle: "", lineWidth: 0, textAlign: "", textBaseline: "",
    fillRect(x, y, w, h) { calls.fills.push({ x, y, w, h, style: ctx.fillStyle }); },
    strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {},
    measureText(t) { const px = Number(/(\d+)px/.exec(ctx.font)[1]); return { width: t.length * px * 0.5 }; },
    fillText(t, x, y) { calls.text.push({ t, x, y, font: ctx.font, style: ctx.fillStyle }); },
  };
  return { ctx, calls };
}

test("every sign string is a label or sub from town.json; hosts carry none", () => {
  const signs = collectSigns(L.places());
  assert.equal(signs.length, town.places.filter((p) => p.kind !== "host").length);
  for (const s of signs) {
    const src = town.places.find((p) => p.id === s.id);
    assert.equal(s.line1, src.label);
    assert.equal(s.line2, src.sub ?? null);
  }
  assert.equal(signLines(L.place("host-ian")), null);
});

test("drawSign only writes line1 and line2 (no invented text such as COMING or dates)", () => {
  for (const s of collectSigns(L.places())) {
    const { ctx, calls } = fakeCtx();
    drawSign(ctx, layoutAtlas(1)[0], s);
    assert.deepEqual(calls.text.map((c) => c.t), s.line2 ? [s.line1, s.line2] : [s.line1], s.id);
  }
});

test("open and coming use the 02 colours: gold on dark board vs dim plate", () => {
  const open = collectSigns(LC.places()).find((s) => s.state === "open");
  const coming = collectSigns(LC.places()).find((s) => s.state === "coming");
  assert.ok(open && coming);
  const a = fakeCtx(); drawSign(a.ctx, layoutAtlas(1)[0], open);
  const b = fakeCtx(); drawSign(b.ctx, layoutAtlas(1)[0], coming);
  assert.equal(a.calls.fills[0].style, "#" + PAL.signBoard.toString(16).padStart(6, "0"));
  assert.equal(a.calls.text[0].style, "#" + PAL.signText.toString(16).padStart(6, "0"));
  assert.equal(b.calls.fills[0].style, "#" + PAL.comingPlate.toString(16).padStart(6, "0"));
  assert.equal(b.calls.text[0].style, "#" + PAL.comingText.toString(16).padStart(6, "0"));
});

test("status comes from town.json: build 7 and build 8 are both open", () => {
  const st = Object.fromEntries(collectSigns(L.places()).map((s) => [s.id, s.state]));
  assert.equal(st["build-7"], "open");
  assert.equal(st["build-8"], "open");
  assert.ok(!Object.values(st).includes("coming"), "no building is coming in the real data");
  const sc = Object.fromEntries(collectSigns(LC.places()).map((s) => [s.id, s.state]));
  assert.equal(sc["build-8"], "coming", "fixture: build 8 unposted");
  assert.equal(sc["build-7"], "open");
  assert.equal(st["build-1"], "open");
});

test("atlas cells: no overlap, inside the atlas, UVs inset by the gutter", () => {
  const n = collectSigns(L.places()).length;
  const cells = layoutAtlas(n);
  assert.equal(cells.length, n);
  const seen = new Set();
  for (const c of cells) {
    assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= ATLAS.w && c.y + c.h <= ATLAS.h);
    assert.ok(!seen.has(c.x + "," + c.y)); seen.add(c.x + "," + c.y);
    assert.ok(c.u0 > c.x / ATLAS.w && c.u1 < (c.x + c.w) / ATLAS.w && c.v0 < c.v1);
    assert.ok(Math.abs((c.u1 - c.u0) * ATLAS.w - (CELL.w - 2 * GUTTER)) < 1e-6);
  }
  assert.throws(() => layoutAtlas(17), RangeError);
});

test("drawAtlas paints a board over the whole atlas and one cell per sign (fake canvas)", () => {
  const { ctx, calls } = fakeCtx();
  const canvas = { getContext: () => ctx };
  const signs = collectSigns(L.places());
  const out = drawAtlas(signs, () => canvas);
  assert.equal(out.cells.length, signs.length);
  assert.equal(calls.text.length, signs.reduce((n, s) => n + (s.line2 ? 2 : 1), 0));
});

test("every building's sign mount fits to 4:1 and sits in front of its face; gate is readable from both sides", () => {
  for (const p of L.places()) {
    if (p.kind === "host") continue;
    const m = makeBuilding(p).sign;
    const f = fitMount(m);
    assert.ok(Math.abs(f.w / f.h - 4) < 1e-9 && f.w <= m.w + 1e-9 && f.h <= m.h + 1e-9, p.id);
    assert.ok(f.w >= 4 && f.h >= 1, p.id + " big enough to read");
    assert.equal(!!m.both, p.variant === "arch");
  }
});

test("sign quad faces along the building normal and carries the cell UVs", () => {
  const p = L.place("build-2");
  const m = makeBuilding(p).sign;
  const g = signGeometry([{ mount: m, cell: layoutAtlas(1)[0] }]);
  assert.equal(g.getAttribute("position").count, 4);
  const nx = g.getAttribute("normal").getX(0), nz = g.getAttribute("normal").getZ(0);
  assert.ok(Math.abs(nx - Math.sin(p.rot)) < 1e-9 && Math.abs(nz - Math.cos(p.rot)) < 1e-9);
  // mount centre = mean of corners
  let cx = 0, cz = 0;
  for (let i = 0; i < 4; i++) { cx += g.getAttribute("position").getX(i) / 4; cz += g.getAttribute("position").getZ(i) / 4; }
  assert.ok(Math.hypot(cx - m.x, cz - m.z) < 1e-6);
});

test("R3c extra signs: SWEETWATER on both depot faces (one cell), Mariposa board at Build 3; 13 of 16 cells", () => {
  const extra = extraSigns(L.props());
  assert.deepEqual(extra.map((e) => e.line1), ["SWEETWATER", "Mariposa"]);
  for (const e of extra) { assert.equal(e.state, "open"); assert.equal(e.line2, null); }
  // every extra string comes from town.json props
  const strings = town.props.flatMap((p) => [p.sign, p.text]).filter(Boolean);
  for (const e of extra) assert.ok(strings.includes(e.line1));
  const [front, back] = extra[0].mounts;
  assert.ok(Math.abs(front.x - (48.5 - 0.08)) < 1e-6 && Math.abs(front.z - 60) < 1e-6 && Math.abs(Math.sin(front.yaw) + 1) < 1e-9, "town face looks -x");
  assert.ok(Math.abs(back.x - (55.5 + 0.08)) < 1e-6 && Math.abs(Math.sin(back.yaw) - 1) < 1e-9, "platform face looks +x");
  for (const m of [front, back]) { assert.ok(m.y - m.h / 2 >= 2.6 - 1e-9 && m.y + m.h / 2 <= 4.0 + 1e-9, "between the door top and the eave"); }
  const b3 = L.place("build-3"), mar = extra[1].mounts[0];
  assert.ok(Math.abs(mar.x - (b3.x + b3.d / 2)) < 2 && Math.abs(mar.z - b3.z) < b3.w / 2 && Math.abs(mar.yaw - b3.rot) < 1e-9, "faces the street at Build 3");
  assert.ok(mar.y - mar.h / 2 > 2.2, "hangs above head height");
  // createSigns with a fake canvas: one cell per extra sign, one quad per mount
  const { ctx, calls } = fakeCtx();
  globalThis.document ??= undefined;
  const mounts = new Map(L.places().filter((p) => p.kind !== "host").map((p) => [p.id, makeBuilding(p).sign]));
  const set = createSigns({ places: L.places(), mounts, makeCanvas: () => ({ getContext: () => ctx, width: ATLAS.w, height: ATLAS.h }), extra });
  const n = collectSigns(L.places()).length;
  assert.equal(set.signs.length, n + 2);
  assert.ok(set.cells.length <= 16 && set.cells.length === 13, "cells " + set.cells.length);
  const placeQuads = L.places().filter((p) => p.kind !== "host").reduce((k, p) => k + (makeBuilding(p).sign.both ? 2 : 1), 0);
  assert.equal(set.mesh.geometry.getAttribute("position").count, (placeQuads + 3) * 4);
  assert.ok(calls.text.some((t) => t.t === "SWEETWATER") && calls.text.some((t) => t.t === "Mariposa"));
  // without extra the atlas is unchanged (11 cells)
  const plain = createSigns({ places: L.places(), mounts, makeCanvas: () => ({ getContext: () => fakeCtx().ctx, width: ATLAS.w, height: ATLAS.h }) });
  assert.equal(plain.cells.length, n);
});
