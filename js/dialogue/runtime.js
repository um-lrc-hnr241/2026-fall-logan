// P3-05: pure dialogue engine (no DOM, no three). Runs the JSON that tools/build_dialogue.py compiles.
//   const talk = createTalk({ store, chars: {id: json}, world: {visited(buildId), loop()} });
//   const view = talk.begin("dolores");      // {id, name, node, beats[], replies[{i,text,to,open,thinker}], ended:false}
//   const next = talk.choose(0);             // next view, or {ended:true, farewell, effects:{open,thinker}}
//   talk.leave();                            // ends early (Esc); counts as a visit
// Guards on a node run top to bottom on entry; the first that matches redirects. Flags live in the store.
const MAX_HOPS = 12;

export function createTalk({ store, chars, world = {} }) {
  let cur = null; // {id, data, rec, node}
  const visited = world.visited || (() => false);
  const loop = world.loop || (() => 1);

  function hasFlag(flag) {
    if (cur.rec.flags.includes(flag)) return true;
    const owner = flag.split(".")[0];
    return owner !== cur.id && chars[owner] ? store.get(owner).flags.includes(flag) : false;
  }
  function test(g) {
    let ok;
    if (g.if === "seen") ok = hasFlag(g.arg);
    else if (g.if === "visited") ok = !!visited(g.arg);
    else if (g.if === "talked") ok = !!store.talked(g.arg);
    else if (g.if === "loop") ok = loop() >= g.n;
    else ok = false;
    return g.neg ? !ok : ok;
  }
  function persist() { store.save(cur.id, cur.rec); }

  function enter(nodeId) {
    let id = nodeId;
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      const nd = cur.data.nodes[id];
      if (!nd) throw new Error(`dialogue ${cur.id}: no node ${id}`);
      const g = nd.guards.find(test);
      if (!g) break;
      id = g.goto;
    }
    const nd = cur.data.nodes[id];
    for (const f of nd.set) if (!cur.rec.flags.includes(f)) cur.rec.flags.push(f);
    for (const f of nd.clear) cur.rec.flags = cur.rec.flags.filter((x) => x !== f);
    cur.node = id;
    cur.rec.last = id;
    persist();
    return view();
  }
  function view() {
    const nd = cur.data.nodes[cur.node];
    return {
      id: cur.id, name: cur.data.name, status: cur.data.status, node: cur.node, ended: false,
      beats: nd.beats.map((b) => ({ ...b })),
      replies: nd.replies.map((r, i) => ({ i, text: r.text, to: r.to, open: r.open, thinker: r.thinker })),
    };
  }

  return {
    begin(id) {
      const data = chars[id];
      if (!data) throw new Error(`no dialogue for ${id}`);
      const rec = store.get(id);
      cur = { id, data, rec, node: null };
      const returning = rec.n > 0;
      rec.n += 1; // a visit counts when it opens
      store.markGreeted(id);
      return enter(returning && data.returnNode ? data.returnNode : data.start);
    },
    choose(i) {
      if (!cur) throw new Error("no open conversation");
      const r = cur.data.nodes[cur.node].replies[i];
      if (!r) throw new Error(`no reply ${i}`);
      for (const f of r.set) if (!cur.rec.flags.includes(f)) cur.rec.flags.push(f);
      const effects = { open: r.open, thinker: r.thinker };
      if (r.to === "end") {
        persist();
        const out = { id: cur.id, ended: true, farewell: cur.data.farewell, effects };
        cur = null;
        return out;
      }
      const v = enter(r.to);
      v.effects = effects;
      return v;
    },
    leave() {
      if (!cur) return null;
      persist();
      const out = { id: cur.id, ended: true, farewell: cur.data.farewell, effects: { open: null, thinker: null } };
      cur = null;
      return out;
    },
    state: () => (cur ? { id: cur.id, node: cur.node, flags: cur.rec.flags.slice() } : null),
    reset: () => { cur = null; store.reset(); },
  };
}

/** Wire the engine into app.hooks (P3-02 registry) so ?obs=1 can read it. */
export function registerTalkHooks(app, talk) {
  app.hooks.register("talk.state", () => talk.state());
  app.hooks.register("talk.reset", () => talk.reset());
}
