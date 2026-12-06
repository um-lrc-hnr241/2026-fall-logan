// Return visits must never dead-end: after the return greeting, offer >=3 real choices (plus leave),
// and no non-leave choice may end the talk straight away.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const J = (p) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
const ids = J("data/dialogue/index.json").ids.filter((id) => !id.startsWith("_"));
const isLeave = (r) => r.text === "(leave)";

// Walk guards top to bottom on entry, as the runtime does.
function land(d, startId, ctx) {
  let id = startId;
  for (let hops = 0; hops < 10; hops++) {
    const g = d.nodes[id].guards.find((x) => {
      if (x.if === "loop") return ctx.loop >= x.n;
      if (x.if === "visited") return ctx.visited.has(x.arg) !== x.neg;
      return false;
    });
    if (!g) return id;
    id = g.goto;
  }
  throw new Error("guard loop");
}

const ALL = ["build-1", "build-2", "build-3", "build-4", "build-5", "build-6", "build-7", "build-8"];
const scenarios = {
  "loop>=2": { loop: 2, visited: new Set() },
  "build-3 visited": { loop: 0, visited: new Set(["build-3"]) },
  "build-5 visited": { loop: 0, visited: new Set(["build-5"]) },
  "loop>=2 and all builds visited": { loop: 3, visited: new Set(ALL) },
};

for (const id of ids) {
  const d = J(`data/dialogue/${id}.json`);
  test(`${id}: return visit never dead-ends`, () => {
    assert.ok(d.returnNode, `${id} has no return_visit`);
    for (const [name, ctx] of Object.entries(scenarios)) {
      const nid = land(d, d.returnNode, ctx);
      const real = d.nodes[nid].replies.filter((r) => !isLeave(r));
      assert.ok(real.length >= 3, `${id} [${name}] node ${nid} offers ${real.length} non-leave choices (need >=3)`);
      for (const r of real) {
        assert.notEqual(r.to, "end", `${id} [${name}] node ${nid}: "${r.text}" ends the talk in 1 choice`);
        assert.ok(d.nodes[r.to], `${id}.${nid} -> ${r.to}`);
      }
    }
  });
}
