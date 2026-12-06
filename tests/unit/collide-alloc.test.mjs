// collide.js cand(): register colliders get one cached entry each (boundsOf once), results match the old behaviour.
import test from "node:test";
import assert from "node:assert/strict";
import { createCollision } from "../../js/controls/collide.js";

// entry creation reads c.id (distance maths never does), so id reads == entries built
function counted(c) {
  const o = { ...c, reads: 0 };
  const id = c.id;
  delete o.id;
  Object.defineProperty(o, "id", { get() { o.reads++; return id; }, enumerable: true });
  return o;
}

test("register collider entries are reused across 10,000 queries and results are unchanged", () => {
  const a = counted({ id: "a", kind: "circle", cx: 5, cz: 5, r: 1 });
  const b = { id: "b", kind: "rect", cx: 8, cz: 5, rot: 0, hw: 1, hd: 1 };
  const reg = { size: 2, near: () => [a, b] };
  const world = { town: { x: [-50, 50], z: [-50, 50] } };
  const withReg = createCollision([], world, { register: () => reg });
  const own = createCollision([{ id: "a", kind: "circle", cx: 5, cz: 5, r: 1 }, b], world);
  const pts = [[5, 5], [5.5, 5.2], [7.2, 5], [8, 5], [0, 0], [6.4, 6.4], [9.5, 4.5]];
  for (let i = 0; i < 10000; i++) {
    const [x, z] = pts[i % pts.length];
    assert.equal(withReg.blocked(x, z), own.blocked(x, z));
    if (i < 200) assert.deepEqual(withReg.resolve(x, z), own.resolve(x, z));
    else withReg.resolve(x, z);
  }
  assert.ok(a.reads <= 2, "boundsOf ran per query: id read " + a.reads + " times");
});
