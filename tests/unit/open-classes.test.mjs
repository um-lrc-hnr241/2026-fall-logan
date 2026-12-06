// syncOpenClasses: body classes for every combination of card / dialogue / help, plus a check that all five old sites use it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { syncOpenClasses } from "../../js/ui/open-classes.js";

function fakeDoc(open) {
  const set = new Set();
  return {
    set,
    body: { classList: { toggle: (c, on) => (on ? set.add(c) : set.delete(c)) } },
    querySelector(sel) {
      const ids = [["#lm-card", "card"], ["#dialogue", "talk"], ["#help-card", "help"]];
      return ids.some(([id, k]) => sel.includes(id + ":not([hidden])") && open[k]) ? {} : null;
    },
  };
}

test("every open/closed combination", () => {
  for (let m = 0; m < 8; m++) {
    const open = { card: !!(m & 1), talk: !!(m & 2), help: !!(m & 4) };
    const d = fakeDoc(open);
    syncOpenClasses(d);
    assert.equal(d.set.has("card-open"), open.card || open.talk || open.help);
    assert.equal(d.set.has("talk-open"), open.talk);
    assert.equal(d.set.has("help-open"), open.help);
  }
});

test("clears stale classes and tolerates missing pieces", () => {
  const d = fakeDoc({});
  ["card-open", "talk-open", "help-open"].forEach((c) => d.set.add(c));
  syncOpenClasses(d);
  assert.equal(d.set.size, 0);
  assert.doesNotThrow(() => { syncOpenClasses(null); syncOpenClasses({}); syncOpenClasses({ body: { classList: {} } }); });
});

test("all five call sites use the helper and none keep the inline copy", () => {
  const files = { "js/dialogue/panel.js": 2, "js/ui/card.js": 2, "js/ui/help.js": 1 };
  for (const [f, n] of Object.entries(files)) {
    const s = readFileSync(new URL("../../" + f, import.meta.url), "utf8");
    assert.match(s, /import \{ syncOpenClasses \} from "[^"]*open-classes\.js"/, f);
    assert.equal(s.split("syncOpenClasses(doc)").length - 1, n, f);
    assert.ok(!s.includes('toggle("card-open"'), f);
  }
});
