// js/ui/ridehud.js (P3-16b): the ride HUD, in the style of the landmark card (dark translucent card, Spectral NT, inline CSS).
// Two pieces: the destination list (number keys 1-9 and click; Esc or the Stay button cancels before departure) and, during the ride, a small
// panel "Next: <stop> . 12 s" with "Enter . Skip" (Enter or a click skips to the arrival). No timers: the owner calls setRide() each frame; the DOM is
// only touched when the shown text changes (once a second), so the per-frame path allocates nothing.
const STYLE_ID = "logan-ridehud-style";
export const RIDE_Z = 47;
const CSS = `
#ride-list, #ride-panel { position: fixed; left: 50%; transform: translateX(-50%); box-sizing: border-box; background: rgba(20,14,10,.94); border: 1px solid rgba(255,192,98,.4); border-radius: 4px; pointer-events: auto;
  font: 500 15px/1.4 "Spectral NT", Georgia, "Times New Roman", serif; color: #f3e6c8; text-shadow: 0 1px 2px #000; }
#ride-list { top: 16%; width: min(22rem, calc(100vw - 2rem)); padding: .8rem 1rem .9rem; }
#ride-panel { top: 4%; padding: .45rem .9rem; display: flex; gap: 1.2rem; align-items: center; white-space: nowrap; }
#ride-list[hidden], #ride-panel[hidden] { display: none; }
#ride-list h2 { margin: 0 0 .5rem; font: inherit; font-size: 1.1rem; letter-spacing: .08em; text-transform: uppercase; color: #ffd98a; }
#ride-list ol { list-style: none; margin: 0 0 .5rem; padding: 0; }
#ride-list li button { display: flex; gap: .7rem; align-items: baseline; width: 100%; text-align: left; margin: 0 0 .25rem; }
#ride-list kbd, #ride-panel kbd { display: inline-block; min-width: 1.5em; padding: 0 .35em; text-align: center; font: inherit; color: #ffd98a; border: 1px solid rgba(255,217,138,.7); border-radius: 4px; background: rgba(255,217,138,.12); }
#ride-list button, #ride-panel button { font: inherit; cursor: pointer; padding: .15rem .6rem; color: #f3e6c8; background: rgba(20,14,10,.78); border: 1px solid rgba(255,192,98,.4); border-radius: 4px; }
#ride-list button:hover, #ride-panel button:hover { background: rgba(255,192,98,.2); }
#ride-list .rl-foot { font-size: .85em; color: #e0c68e; }
@media (prefers-reduced-motion: no-preference) { #ride-list, #ride-panel { animation: rh-in .12s ease-out; } }
@keyframes rh-in { from { opacity: 0; } to { opacity: 1; } }
`;

export function createRideHud({ doc, ui, input } = {}) {
  let list = null, listEl = null, ol = null, panel = null, nextEl = null, removeEsc = null;
  let items = [], onPick = null, onCancel = null, onSkip = null, lastText = "";
  const state = () => ({ listOpen: !!list, items: items.map((i) => ({ ...i })), panelShown: !!panel && !panel.hidden, text: lastText });
  const mount = (name, el) => { if (ui && ui.mount) ui.mount(name, el, { z: RIDE_Z }); else if (doc) doc.body.appendChild(el); };
  if (doc) {
    if (!doc.getElementById(STYLE_ID)) { const st = doc.createElement("style"); st.id = STYLE_ID; st.textContent = CSS; doc.head.appendChild(st); }
    listEl = doc.createElement("div");
    listEl.id = "ride-list"; listEl.hidden = true;
    listEl.setAttribute("role", "dialog"); listEl.setAttribute("aria-labelledby", "ride-list-title");
    const h = doc.createElement("h2"); h.id = "ride-list-title"; h.textContent = "Where to?";
    ol = doc.createElement("ol");
    const foot = doc.createElement("div"); foot.className = "rl-foot";
    const k = doc.createElement("kbd"); k.textContent = "Esc";
    foot.append(k, doc.createTextNode(" to stay"));
    listEl.append(h, ol, foot);
    mount("rideList", listEl);
    panel = doc.createElement("div");
    panel.id = "ride-panel"; panel.hidden = true;
    nextEl = doc.createElement("span");
    const skip = doc.createElement("button"); skip.type = "button";
    const k2 = doc.createElement("kbd"); k2.textContent = "Enter";
    skip.append(k2, doc.createTextNode(" Skip"));
    skip.addEventListener("click", () => { if (onSkip) onSkip(); });
    panel.append(nextEl, skip);
    mount("rideHud", panel);
  }
  function pick(n) { // 1-based
    if (!list || n < 1 || n > items.length) return false;
    const it = items[n - 1], cb = onPick;
    hideList();
    if (cb) cb(it.index);
    return true;
  }
  function hideList() {
    if (removeEsc) { removeEsc(); removeEsc = null; }
    if (listEl) listEl.hidden = true;
    const was = !!list;
    list = null;
    return was;
  }
  function cancel() { const cb = onCancel, was = hideList(); if (was && cb) cb(); return was; }
  if (input && input.on) {
    for (let n = 1; n <= 9; n++) input.on("Digit" + n, () => { pick(n); });
    input.on("Enter", () => { if (panel && !panel.hidden && onSkip) onSkip(); });
  }
  return {
    state, pick, cancel, hideList, el: listEl, panel,
    /** entries [{index, label}] (stop index, display name); picks call cb(index); Esc / Stay call cancelCb. */
    showList(entries, cb, cancelCb) {
      hideList();
      items = entries.map((e) => ({ index: e.index, label: e.label })); onPick = cb; onCancel = cancelCb; list = items;
      if (ol) {
        ol.textContent = "";
        items.forEach((it, n) => {
          const li = doc.createElement("li"), b = doc.createElement("button"), kb = doc.createElement("kbd");
          b.type = "button"; b.dataset.dest = String(it.index);
          kb.textContent = String(n + 1);
          b.append(kb, doc.createTextNode(it.label));
          b.addEventListener("click", () => pick(n + 1));
          li.appendChild(b); ol.appendChild(li);
        });
        listEl.hidden = false;
      }
      if (input && input.pushEsc) removeEsc = input.pushEsc(() => { cancel(); return true; });
      return true;
    },
    showRide(skipCb) { onSkip = skipCb; lastText = ""; if (panel) panel.hidden = false; },
    /** Per frame: label of the next stop and seconds left; repaints only when the whole-second text changes. */
    setRide(label, secs) {
      const s = Math.ceil(secs);
      if (!panel || (s === this._s && label === this._l)) return;
      this._s = s; this._l = label;
      lastText = "Next: " + label + " · " + s + " s";
      nextEl.textContent = lastText;
    },
    hideRide() { if (panel) panel.hidden = true; onSkip = null; this._s = -1; this._l = null; },
  };
}
