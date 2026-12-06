// js/ui/help.js (P3-03): the "Controls" button (top-right) and its card listing every input the visitor can use.
// Shown in WALK and MAP only (never LANDING, FLY_IN, FLY_UP, READER, TALK, RIDE). Never opens by itself.
// Opens: click the button, or H. Closes: Esc, a click outside, the button again, H again, or leaving WALK/MAP.
// While the card is open WASD and the other game keys are IGNORED (the card is [data-no-game-keys]); the card stays open and
// walking is untouched afterwards (nothing is held, nothing is stolen). H does nothing while typing in a field (input.js).
// Focus: opening moves focus into the card; Esc and the button return it to the button.
// Rows come from one data array (HELP_ROWS). Later features add rows with help.addRow(row) or the hook
// app.hooks.register("help.addRow") (read at call time through __logan.ext("help.addRow")); "help.state" reports {open, shown, rows}.
// A row: {id, keys: ["W","A","S","D"], action: "Walk", note?: "..."}; keys are separate badges, "/" between groups is plain text.
// Style: the dark translucent card and Spectral font of the name cards. All CSS here; no external fonts. Reduced motion: no animation.
import { syncOpenClasses } from "./open-classes.js";

const STYLE_ID = "logan-help-style";
const FONT_URL = "archive/fonts/spectral-500.woff2";
export const HELP_Z = 46; // above the name cards (45), below the ride HUD (47), prompt (52), reader (90) and skip link (100)
export const SHOW_IN = Object.freeze(["WALK", "MAP"]);

/** Every real binding (checked against controller.js, input.js, pointer.js, jump.js, places.js, diorama.js). */
export const HELP_ROWS = Object.freeze([
  { id: "walk", keys: ["W", "A", "S", "D"], action: "Walk", note: "Up and Down arrows walk too; Left and Right arrows turn" },
  { id: "turn", keys: ["←", "→"], action: "Turn" },
  { id: "look", keys: ["Mouse"], action: "Look", note: "Drag to look. Press L to lock the mouse for free look, L or Esc to let go" },
  { id: "run", keys: ["Shift"], action: "Run" },
  { id: "jump", keys: ["Space"], action: "Jump" },
  { id: "open", keys: ["E"], action: "Open a building", note: "Press E at a door or sign" },
  { id: "map", keys: ["M"], action: "Map" },
  { id: "locations", keys: ["F"], action: "Locations menu" },
  { id: "home", keys: ["G"], action: "Back to the town entrance" },
  { id: "click", keys: ["Click"], action: "Walk to a spot or pick a place", note: "Two-finger scroll walks and turns" },
  { id: "esc", keys: ["Esc"], action: "Close or step back" },
  { id: "help", keys: ["H"], action: "This card" },
]);

const CSS = `
@font-face { font-family: "Spectral NT"; src: url("${FONT_URL}") format("woff2"); font-weight: 500; font-style: normal; font-display: swap; }
#help { position: fixed; inset: 0; pointer-events: none; font: 500 15px/1.3 "Spectral NT", Georgia, "Times New Roman", serif; color: #f3e6c8; text-shadow: 0 1px 2px #000; }
#help[hidden], #help [hidden] { display: none; }
#help-btn { position: absolute; top: 1rem; right: 1rem; pointer-events: auto; cursor: pointer; padding: .3rem .7rem; font: inherit; letter-spacing: .04em; color: #ffd98a;
  background: rgba(20,14,10,.78); border: 1px solid rgba(255,192,98,.4); border-radius: 4px; text-shadow: 0 1px 2px #000; }
#help-btn:hover, #help-btn[aria-expanded="true"] { background: rgba(255,192,98,.2); border-color: #ffd98a; }
#help-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
#help-card { position: absolute; top: 3.4rem; right: 1rem; box-sizing: border-box; width: min(21rem, calc(100vw - 2rem)); max-height: calc(100vh - 4.8rem); overflow: auto;
  pointer-events: auto; padding: .7rem .9rem .8rem; background: rgba(20,14,10,.94); border: 1px solid rgba(255,192,98,.4); border-radius: 4px; }
#help-card:focus { outline: none; }
#help-card:focus-visible { outline: 2px solid #ffd98a; outline-offset: 2px; }
#help-card h2 { margin: 0 0 .45rem; font: inherit; font-size: 1.05rem; letter-spacing: .08em; text-transform: uppercase; color: #ffd98a; }
#help-card ul { list-style: none; margin: 0; padding: 0; }
#help-card li { display: flex; gap: .7rem; align-items: baseline; padding: .22rem 0; border-top: 1px solid rgba(255,192,98,.18); }
#help-card li:first-child { border-top: 0; }
#help-card .help-keys { flex: 0 0 6.2rem; display: flex; flex-wrap: wrap; gap: .2rem; }
#help-card kbd { display: inline-block; min-width: 1.5em; padding: 0 .35em; text-align: center; font: inherit; font-size: .9em; color: #ffd98a;
  border: 1px solid rgba(255,217,138,.7); border-radius: 4px; background: rgba(255,217,138,.12); }
#help-card .help-what { flex: 1 1 auto; }
#help-card .help-note { display: block; font-size: .82em; color: #e0c68e; }
@media (max-width: 700px), (max-height: 520px) { #help-btn { min-height: 40px; } #help-card { background: rgb(20,14,10); } #help-card { max-height: calc(100vh - 4.8rem); max-height: calc(100dvh - 4.8rem); } }
@media (prefers-reduced-motion: no-preference) { #help-card { animation: help-in .12s ease-out; } }
@keyframes help-in { from { opacity: 0; } to { opacity: 1; } }
`;

/** Pure: should the button show in this mode? */
export const shownIn = (mode) => SHOW_IN.includes(mode);

/** Pure: validate and normalise a row; returns null when unusable. */
export function normRow(r) {
  if (!r || typeof r.id !== "string" || !r.id || typeof r.action !== "string" || !Array.isArray(r.keys) || !r.keys.length) return null;
  return { id: r.id, keys: r.keys.map(String), action: r.action, note: typeof r.note === "string" ? r.note : "" };
}

export function initHelp(app, env = {}) {
  const win = env.win || (typeof window !== "undefined" ? window : undefined);
  const doc = env.doc || (typeof document !== "undefined" ? document : undefined);
  const rows = HELP_ROWS.map((r) => ({ ...r, keys: [...r.keys] }));
  let open = false;
  let removeEsc = null;
  const modeNow = () => (app.mode ? app.mode.current : "LANDING");
  const state = () => ({ open, shown: !!doc && !!root && !root.hidden, rows: rows.map((r) => ({ ...r, keys: [...r.keys] })) });
  let root = null, btn = null, card = null, list = null;

  function addRow(row, before) {
    const r = normRow(row);
    if (!r) return false;
    const i = rows.findIndex((x) => x.id === r.id);
    if (i >= 0) rows[i] = r;
    else {
      const at = before ? rows.findIndex((x) => x.id === before) : -1;
      if (at >= 0) rows.splice(at, 0, r); else rows.push(r);
    }
    paintRows();
    return true;
  }

  function paintRows() {
    if (!list) return;
    list.textContent = "";
    for (const r of rows) {
      const li = doc.createElement("li");
      li.dataset.row = r.id;
      const k = doc.createElement("span");
      k.className = "help-keys";
      for (const key of r.keys) { const b = doc.createElement("kbd"); b.textContent = key; k.appendChild(b); }
      const what = doc.createElement("span");
      what.className = "help-what";
      what.textContent = r.action;
      if (r.note) { const n = doc.createElement("span"); n.className = "help-note"; n.textContent = r.note; what.appendChild(n); }
      li.append(k, what);
      list.appendChild(li);
    }
  }

  function setOpen(v, o = {}) {
    v = !!v && !!root && !root.hidden;
    if (v === open) return;
    open = v;
    if (btn) btn.setAttribute("aria-expanded", v ? "true" : "false");
    if (card) card.hidden = !v;
    if (doc) syncOpenClasses(doc);
    const input = app.controls && app.controls.input;
    if (v) {
      if (input && typeof input.clear === "function") input.clear(); // no stuck movement key while the card has focus
      if (input && typeof input.pushEsc === "function" && !removeEsc) removeEsc = input.pushEsc(() => { setOpen(false, { focus: true }); return true; });
      if (card) card.focus({ preventScroll: true });
    } else {
      if (removeEsc) { removeEsc(); removeEsc = null; }
      const inside = doc && card && card.contains(doc.activeElement);
      if ((o.focus || inside) && btn && !root.hidden) btn.focus({ preventScroll: true });
    }
  }

  function applyMode(mode) {
    if (!root) return;
    const show = shownIn(mode);
    root.hidden = !show;
    if (!show) setOpen(false);
  }

  if (doc) {
    if (!doc.getElementById(STYLE_ID)) {
      const st = doc.createElement("style");
      st.id = STYLE_ID;
      st.textContent = CSS;
      doc.head.appendChild(st);
    }
    root = doc.createElement("div");
    root.id = "help";
    root.hidden = true;
    btn = doc.createElement("button");
    btn.type = "button";
    btn.id = "help-btn";
    btn.textContent = "Controls";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", "help-card");
    btn.setAttribute("aria-keyshortcuts", "H");
    card = doc.createElement("div");
    card.id = "help-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-labelledby", "help-title");
    card.tabIndex = -1;
    card.hidden = true;
    card.setAttribute("data-no-game-keys", ""); // WASD and the other game keys are ignored while focus is in the card
    const title = doc.createElement("h2");
    title.id = "help-title";
    title.textContent = "Controls";
    list = doc.createElement("ul");
    card.append(title, list);
    root.append(btn, card);
    paintRows();
    if (app.ui && typeof app.ui.mount === "function") app.ui.mount("help", root, { z: HELP_Z });
    else doc.body.appendChild(root);

    btn.addEventListener("click", () => setOpen(!open, { focus: true }));
    // H inside the card is ignored by the key router ([data-no-game-keys]), so the card closes itself
    card.addEventListener("keydown", (e) => { if (e.code === "KeyH" && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); setOpen(false, { focus: true }); } });
    // a click or touch outside the card and the button closes it (and is not swallowed: the click still walks)
    doc.addEventListener("pointerdown", (e) => {
      if (!open) return;
      const t = e.target;
      if (t && typeof t.closest === "function" && (t.closest("#help-card") || t.closest("#help-btn"))) return;
      setOpen(false);
    }, true);
  }

  const input = app.controls && app.controls.input;
  if (input && typeof input.on === "function") input.on("KeyH", () => { if (root && !root.hidden) setOpen(!open); });
  if (app.bus && typeof app.bus.on === "function") app.bus.on("mode:enter", (e) => applyMode(e && e.mode));
  applyMode(modeNow());

  const handle = { addRow, state, open: () => setOpen(true), close: () => setOpen(false), toggle: () => setOpen(!open), rows: () => state().rows, el: root, button: btn, card };
  if (app.hooks && typeof app.hooks.register === "function") {
    app.hooks.register("help.state", state);
    app.hooks.register("help.addRow", addRow);
  }
  return handle;
}
