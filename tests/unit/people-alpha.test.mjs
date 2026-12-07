// People are listed alphabetically by displayed name: region map list, badge popup, Locations menu.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as region from "../../js/map/region.js";
import { buildLocations } from "../../js/ui/locations.js";

const figures = JSON.parse(readFileSync(new URL("../../data/cast.json", import.meta.url), "utf8")).figures;
const cmp = (a, b) => a.toLowerCase().localeCompare(b.toLowerCase());

test("sortByName is case-insensitive and non-mutating", () => {
  const src = [{ name: "teddy" }, { name: "Man in Black" }, { name: "Dolores" }, { name: "The Judge" }];
  const out = region.sortByName(src).map((x) => x.name);
  assert.deepEqual(out, ["Dolores", "Man in Black", "teddy", "The Judge"]);
  assert.equal(src[0].name, "teddy");
});

test("Locations People group is alphabetical by displayed name", () => {
  const names = buildLocations({ figures }).filter((l) => l.kind === "person").map((l) => l.name);
  assert.ok(names.length > 3);
  assert.deepEqual(names, [...names].sort(cmp));
});
