// Release minifier (tools/release.py minify_js): tricky inputs survive, output is valid JS and behaves the same.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "../..");
const py = (code, input) => spawnSync("python3", ["-P", "-c", `import sys; sys.path.insert(0, "tools"); import release; sys.stdout.write(release.minify_js(sys.stdin.read()))\n${code}`], { cwd: root, input, encoding: "utf8" });
const min = (src) => { const r = py("", src); assert.equal(r.status, 0, r.stderr); return r.stdout; };
const run = (src) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "min-")), "t.mjs"); fs.writeFileSync(f, src); const r = spawnSync("node", [f], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout; };

const TRICKY = `
// leading comment
/* block
   comment */
const a = "http://x.y/*not a comment*/ // nor this";
const b = 'it\\'s // fine';
const re = /[/]\\/\\/*x+/g; // regex with slashes and a class
const n = 10 / 2 / 5;
const t = \`v=\${ a.length > 3 ? \`in\${"}"}\` : "no" } // keep \${1 + 1} /* keep */\`;
let x = 1; let y = 2;
const z = x + +y - -x;
const o = { k: 1, f() { return /ab+/.test("abb") } };
const s = \`a\\\`b\`;
console.log(a, b, re.source, n, t, z, o.f(), s, "a\\
b");
console.log(typeof /x/, [1, 2, 3].map((v) => v * 2).join());
`;

test("minified output runs identically and is smaller", () => {
  const m = min(TRICKY);
  assert.ok(m.length < TRICKY.length);
  assert.equal(run(m), run(TRICKY));
});

test("comment-like text inside strings, templates and regexes is kept", () => {
  const m = min(TRICKY);
  for (const k of ["http://x.y/*not a comment*/ // nor this", "// keep ", "/* keep */", "/[/]\\/\\/*x+/g"]) assert.ok(m.includes(k), k);
  assert.ok(!m.includes("leading comment") && !m.includes("block"));
});

test("line breaks stay (ASI) and unterminated input fails loudly", () => {
  assert.equal(run(min("const a = 1\nconst b = 2\nconsole.log(a + b)\n")), "3\n");
  assert.notEqual(py("", "const s = 'oops").status, 0);
  assert.notEqual(py("", "const t = `oops").status, 0);
});
