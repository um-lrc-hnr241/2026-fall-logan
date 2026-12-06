import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../../", import.meta.url));
const town = JSON.parse(readFileSync(root + "data/town.json", "utf8"));
const dir = mkdtempSync(join(tmpdir(), "wp1-validate-"));

function run(t, name) {
  const f = join(dir, name + ".json");
  writeFileSync(f, JSON.stringify(t));
  const r = spawnSync("python3", ["-I", root + "tools/validate_town.py", f], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}
const mutate = (fn) => { const t = structuredClone(town); fn(t); return t; };

test("data/town.json passes", () => {
  const r = spawnSync("python3", ["-I", root + "tools/validate_town.py"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /href-exists check skipped/);
});

const bad = {
  "old well inside the church": [(t) => { t.props.find((p) => p.type === "well").pos = [0, 6]; }, /well:\d+ overlaps build-8/],
  "duplicate id": [(t) => { t.places[2].id = "build-1"; }, /duplicate id/],
  "building outside bounds": [(t) => { t.places.find((p) => p.id === "build-1").pos = [-70, 70]; }, /outside bounds/],
  "building inside the street": [(t) => { t.places.find((p) => p.id === "build-2").pos = [3, 65]; }, /intrudes into the street/],
  "two buildings closer than 2 m": [(t) => { t.places.find((p) => p.id === "build-3").pos = [-15, 63]; }, /closer than 2.0 m/],
  "fence key from_ is rejected": [(t) => { const f = t.props.find((p) => p.type === "fence"); f.from_ = f.from; delete f.from; }, /from_/],
  "prop inside the street": [(t) => { t.props.push({ type: "cactus", pos: [0, 50] }); }, /intrudes into the street/],
  "prop on a building": [(t) => { t.props.push({ type: "cactus", pos: [-15, 70] }); }, /overlaps build-1/],
  "fence across the gate posts": [(t) => { t.props.find((p) => p.type === "fence").to = [-5, 88]; }, /overlaps gate:post/],
  "non-finite pose": [(t) => { t.places[1].pos = [null, 70]; }, /pos must be/],
  "leading slash href": [(t) => { t.places[1].href = "/archive/builds/build-1.html"; }, /href must be/],
  "missing gate": [(t) => { t.places = t.places.filter((p) => p.id !== "gate"); }, /'gate' missing/],
  // p2-03 R3c rules
  "visible perimeter fence": [(t) => { t.props.push({ type: "fence", from: [-59.4, -49.4], to: [0, -49.4] }); }, /must be invisible/],
  "fence closes the platform edge": [(t) => { t.props.push({ type: "fence", from: [59.4, 40], to: [59.4, 80], invisible: true }); }, /closes the platform edge/],
  "track inside the train clearance": [(t) => { t.props.find((p) => p.type === "track").from = [62, -60]; }, /track: .*passes 2\.\d+ m .*need 3\.4 /],
  "station without w": [(t) => { delete t.props.find((p) => p.type === "station").w; }, /station needs positive w, d, h/],
  "station on a building": [(t) => { t.props.find((p) => p.type === "station").pos = [15, 60]; }, /station:\d+ overlaps build-2/],
  "board at an unknown place": [(t) => { t.props.find((p) => p.type === "board").at = "build-9"; }, /not a place id/],
  "board without text": [(t) => { t.props.find((p) => p.type === "board").text = " "; }, /board needs text/],
  "invisible on a lamp": [(t) => { t.props.find((p) => p.type === "track").invisible = true; }, /invisible must be/],
  "too many colliders": [(t) => { for (let i = 0; i < 30; i++) t.props.push({ type: "lamp", pos: [-50 + i * 0.9, -40] }); }, /max 60/],
  "platform walled off": [(t) => {
    t.props.push(...[[[55.2, 40], [59.4, 40]], [[55.2, 40], [55.2, 80]], [[55.2, 80], [59.4, 80]]].map(([from, to]) => ({ type: "fence", from, to, invisible: true })));
  }, /platform .* not reachable/],
};
for (const [name, [fn, re]] of Object.entries(bad)) {
  test("fixture must fail: " + name, () => {
    const r = run(mutate(fn), name.replace(/\W+/g, "-"));
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, re);
  });
}

test("walled-in approach is reported unreachable", () => {
  // box in build-5's approach (-6.5,25) with a ring of cacti; must fail with a reach error
  const t = mutate((x) => {
    for (const [dx, dz] of [[-1.2, 0], [1.2, 0], [0, -1.2], [0, 1.2], [-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]]) x.props.push({ type: "lamp", pos: [-6.5 + dx, 25 + dz], r: 0.5 });
  });
  const r = run(t, "walled");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /build-5 approach .* (not reachable|lies inside)/);
});

test("--hrefs: checks files exist when asked", () => {
  const r = spawnSync("python3", ["-I", root + "tools/validate_town.py", root + "data/town.json", "--hrefs", dir], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /href: gate -> archive\/index.html does not exist/);
});
