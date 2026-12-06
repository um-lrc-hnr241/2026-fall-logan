// js/bus.js: tiny event bus for in-page events (master conv. 17).
// Bus events: map:open, map:close, place:select, place:open, walk:start, mode:exit, mode:enter.
// P3-02 adds dialogue:*, player:jump|land, landmark:near|found|used, train:*, ride:* (emitted by later packages).
// (visited/loop go out as window CustomEvents `logan:visited {id}` and `logan:loop {n}`, not here.)
export const BUS_EVENTS = Object.freeze(["map:open", "map:close", "place:select", "place:open", "walk:start", "mode:exit", "mode:enter",
  "dialogue:open", "dialogue:close", "player:jump", "player:land", "landmark:near", "landmark:found", "landmark:used",
  "train:call", "train:approach", "train:arrived", "train:departing", "train:gone", "ride:board", "ride:leg", "ride:alight"]);

export function createBus() {
  const map = new Map();
  const bus = {
    on(name, fn) {
      if (typeof fn !== "function") throw new TypeError("bus.on: listener must be a function");
      if (!map.has(name)) map.set(name, new Set());
      map.get(name).add(fn);
      return () => bus.off(name, fn);
    },
    once(name, fn) {
      const off = bus.on(name, (...a) => { off(); fn(...a); });
      return off;
    },
    off(name, fn) {
      const set = map.get(name);
      if (set) set.delete(fn);
    },
    emit(name, detail) {
      const set = map.get(name);
      if (!set) return 0;
      let n = 0;
      for (const fn of [...set]) {
        try { fn(detail); n++; } catch (err) { console.error(`bus: listener for "${name}" threw`, err); }
      }
      return n;
    },
    listenerCount: (name) => (map.get(name) ? map.get(name).size : 0),
  };
  return bus;
}
