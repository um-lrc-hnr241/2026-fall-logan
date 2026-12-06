// js/ui/layers.js (P3-02): the z-order table (master 3.3) and app.ui.mount(name, el, {z}). Existing layers keep the z their own
// files set; layers.test.mjs checks both sides. New overlays (dialogue, prompt, cards, ride HUD, overhead, compass) mount here.
export const Z = Object.freeze({
  skip: 100, soundDock: 95, reader: 90, entry: 60, modeFade: 55, dialogue: 54, prompt: 52, slowNote: 50,
  landmarkCard: 48, rideHud: 47, overhead: 45, compass: 41, hud: 40, walkFade: 40,
});

export function createLayers(doc = typeof document !== "undefined" ? document : null) {
  const m = new Map();
  return {
    mount(name, el, o = {}) {
      const z = o.z ?? Z[name];
      if (!Number.isFinite(z) || m.has(name)) throw new RangeError(`ui.mount: "${name}" has no z or is already mounted`);
      el.dataset.layer = name;
      el.style.zIndex = String(z);
      const host = o.parent || (doc && doc.body);
      if (host) host.appendChild(el);
      m.set(name, el);
      return el;
    },
    unmount(name) {
      const el = m.get(name);
      if (el && el.parentNode) el.parentNode.removeChild(el);
      return m.delete(name);
    },
    get: (name) => m.get(name) || null,
  };
}
