// Episode tags + note: the talk panel shows each character's real overhead quote with its source, plus the footer note.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createPanel, quoteSource, noteText } from "../../js/dialogue/panel.js";
import { makeDoc } from "./interact-fakedom.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const J = (p) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
const open = (id) => { const d = J(`data/dialogue/${id}.json`); const p = createPanel({ doc: makeDoc() }); p.open(d.name, d); return { d, s: p.state(), p }; };

test("clementine: quote, episode tag and the note", () => {
  const { s } = open("clementine");
  assert.match(s.quote, /Oh, you.re new\./);
  assert.equal(s.quoteSrc, "S1E3 The Stray");
  assert.equal(s.note, "Lines with an episode tag are quoted from the show. Everything else is written for this site in Clementine’s voice.");
});

test("wyatt: overhead is credited to Wyatt", () => {
  const { s, d } = open("wyatt");
  assert.equal(d.overheadBy, "Wyatt");
  assert.equal(s.quoteSrc, "Wyatt · S2E3 Virtù e Fortuna");
  assert.match(s.quote, /Call me Wyatt\./);
});

test("empty overhead: no quote, no tag, note still shows", () => {
  const { s } = open("jamesdelos");
  assert.equal(s.quote, ""); assert.equal(s.quoteSrc, "");
  assert.match(s.note, /written for this site in James/);
  assert.equal(quoteSource({ overhead: "", overheadSrc: "" }), "");
  assert.equal(quoteSource({ overhead: "x", overheadSrc: "own" }), "");
  assert.match(noteText("Ford"), /in Ford’s voice\.$/);
});

test("echo tag shows only when a node has one", () => {
  const { p } = open("clementine");
  p.showView({ beats: [{ kind: "narr", text: "A long enough line." }], replies: [] }, "S1E4"); assert.equal(p.state().echo, "echoes S1E4");
  p.showView({ beats: [{ kind: "narr", text: "A long enough line." }], replies: [] }); assert.equal(p.state().echo, "");
});

test("every non-empty overhead has an episode source; no scripts carry echoes yet; bad echo fails the build", () => {
  for (const id of J("data/dialogue/index.json").ids) {
    const d = J(`data/dialogue/${id}.json`);
    if (d.overhead) assert.match(d.overheadSrc, /^S[12]E(10|[1-9]) |^own$/, id);
    for (const nd of Object.values(d.nodes)) if (id !== "wyatt") assert.equal(nd.echo, undefined, id);
  }
  const f = path.join(fs.mkdtempSync("/tmp/ct-echo-"), "x.dlg");
  fs.writeFileSync(f, "character: _x\nname: X\nstatus: DRAFT\nthinker: jaynes\nsrc: own\noverhead: Hi.\nfarewell: Bye.\n== start ==\necho: S3E1\nX: \"Hi.\"\n  * (leave)\n");
  const r = spawnSync("python3", ["tools/build_dialogue.py", "--check", f], { cwd: root, encoding: "utf8" });
  assert.notEqual(r.status, 0); assert.match(r.stderr + r.stdout, /echo 'S3E1'/);
});
