// BUG-1 (bug hunt Dec 4): the sound dock must stay above the reader overlay so music can be muted while a Build is open,
// and below the header strip (Skip link, z-index 100).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const z = (file, sel) => {
  const src = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  const m = src.match(new RegExp(`\\${sel}\\s*\\{[^}]*z-index:\\s*(\\d+)`));
  assert.ok(m, `${sel} z-index not found in ${file}`);
  return Number(m[1]);
};
test("sound dock sits above the reader and below the header strip", () => {
  const dock = z("js/ui/sound-dock.js", ".sound-dock"), reader = z("js/interact/reader.js", ".reader");
  assert.ok(dock > reader, `dock ${dock} must be above reader ${reader}`);
  assert.ok(dock < 100, `dock ${dock} must stay under the header strip (100)`);
});
