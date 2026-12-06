import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const rd = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const SENTENCE = "I built this site, first as his maze and now as this town you can walk through.";

test("archive/members/jonah.html carries the intro", () => {
  assert.ok(rd("archive/members/jonah.html").includes(SENTENCE));
});

test("no member page shows the 'writes their introduction' TODO box", () => {
  const files = readdirSync(new URL("../../archive/members/", import.meta.url)).filter((f) => f.endsWith(".html"));
  assert.ok(files.length >= 6);
  for (const f of files) assert.ok(!rd("archive/members/" + f).includes("writes their introduction"), f);
});

