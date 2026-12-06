// js/ui/hud.js (WP8): HUD shell. app.hud = initHud(app) -> {setPrompt(model|null), setProgress(loop,k,m), toast(text, ms), onMode()}.
// Slots: bottom-centre prompt card, bottom-left "Locations" button (menu: js/ui/locations.js), top-centre toasts (role=status).
// The Skip link is plain HTML in index.html; the HUD never covers it (header strip stays free, z-index of everything
// here is below #skip's 100) and never takes pointer events. WP9 adds the host panel into the prompt slot.
import { STR } from "../interact/strings.js";

const STYLE_ID = "logan-hud-style";
const CSS = `
#hud { position: fixed; inset: 0; z-index: 40; pointer-events: none; font: 400 1rem/1.35 Georgia, "Times New Roman", serif; color: #f4efe0;
  text-shadow: 0 0 3px #0b1020, 0 1px 2px #0b1020, 0 0 8px rgba(11,16,32,.9); }
#hud[hidden] { display: none; }
.hud-prompt { position: absolute; left: 50%; bottom: 3.2rem; transform: translateX(-50%); min-width: 12rem; max-width: min(92vw, 28rem); box-sizing: border-box;
  padding: .6rem 1.1rem; text-align: center; background: rgba(11,16,32,.8); border: 1px solid rgba(255,217,138,.6); border-radius: 8px; }
.hud-prompt[hidden] { display: none; }
.hud-prompt .hud-action { display: block; font-size: 1.15rem; font-weight: 600; color: #ffd98a; }
.hud-prompt .hud-key { display: inline-block; min-width: 1.4em; padding: 0 .3em; margin-right: .15em; border: 1px solid #ffd98a; border-radius: 4px; background: rgba(255,217,138,.15); }
.hud-prompt .hud-sub { display: block; font-size: .95rem; color: #e8e4d8; }
.hud-prompt[data-coming] .hud-action { color: #e8e4d8; font-weight: 400; }
.hud-loc { position: absolute; left: 1rem; bottom: 1rem; pointer-events: auto; cursor: pointer; display: flex; align-items: center; gap: .55rem; font: 600 1.15rem/1.2 Georgia, "Times New Roman", serif;
  padding: .6rem 1.1rem; color: #ffd98a; background: rgba(11,16,32,.92); border: 2px solid #ffd98a; border-radius: 8px; box-shadow: 0 0 14px rgba(255,217,138,.45), 0 3px 10px rgba(0,0,0,.6); text-shadow: none; }
.hud-loc:hover, .hud-loc:focus-visible { background: rgba(255,217,138,.25); }
.hud-loc[hidden] { display: none; }
.hud-loc kbd { font: inherit; font-size: .8rem; padding: 0 .35em; border: 1px solid #ffd98a; border-radius: 4px; background: rgba(255,217,138,.15); }
.hud-back { position: absolute; left: 1rem; bottom: 4.6rem; pointer-events: auto; cursor: pointer; padding: .3rem .7rem; font: inherit; color: #ffd98a; background: rgba(11,16,32,.8); border: 1px solid rgba(255,217,138,.6); border-radius: 4px; }
.hud-back[hidden] { display: none; }
.hud-back:hover { background: rgba(255,217,138,.2); }
.hud-toast { position: absolute; left: 50%; top: 4.2rem; transform: translateX(-50%); max-width: min(92vw, 30rem); padding: .45rem .9rem; text-align: center;
  background: rgba(11,16,32,.88); border: 1px solid rgba(255,217,138,.6); border-radius: 6px; }
@media (max-width: 700px), (max-height: 520px) { .hud-loc, .hud-back { min-height: 40px; box-sizing: border-box; } .hud-prompt { bottom: 4.8rem; } .hud-back:not([hidden]) ~ .hud-prompt { bottom: 8rem; } .hud-toast { top: 5.6rem; } body.card-open .hud-prompt, body.card-open .hud-toast { visibility: hidden; } }
.hud-toast[hidden] { display: none; }
`;

export function initHud(app, env = {}) {
  const win = env.win || (typeof window !== "undefined" ? window : undefined);
  const doc = env.doc || (typeof document !== "undefined" ? document : undefined);
  let promptModel = null;
  let progress = null;
  let timer = null;
  if (!doc) { // node (contract tests): state only
    return {
      setPrompt(m) { promptModel = m || null; }, get prompt() { return promptModel; },
      setProgress(loop, k, m) { progress = { loop, k, m }; }, toast() {}, onMode() {}, setFar() {},
    };
  }
  if (!doc.getElementById(STYLE_ID)) {
    const st = doc.createElement("style");
    st.id = STYLE_ID;
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const root = doc.createElement("div");
  root.id = "hud";
  const card = doc.createElement("div");
  card.id = "hud-prompt";
  card.className = "hud-prompt";
  card.setAttribute("role", "status");
  card.setAttribute("aria-live", "polite");
  card.hidden = true;
  const count = doc.createElement("button");
  count.type = "button";
  count.id = "locations-btn";
  count.className = "hud-loc";
  count.setAttribute("aria-keyshortcuts", "F");
  count.setAttribute("aria-haspopup", "dialog");
  count.innerHTML = '<span aria-hidden="true">&#9906;</span><span>Locations</span><kbd aria-hidden="true">F</kbd>';
  count.hidden = true;
  count.addEventListener("click", () => { if (app.locations && app.locations.open) app.locations.open(); });
  const toastEl = doc.createElement("div");
  toastEl.id = "hud-toast";
  toastEl.className = "hud-toast";
  toastEl.setAttribute("role", "status");
  toastEl.hidden = true;
  const back = doc.createElement("button");
  back.type = "button";
  back.id = "hud-back";
  back.className = "hud-back";
  back.textContent = "Back to town";
  back.setAttribute("aria-keyshortcuts", "B");
  back.hidden = true;
  back.addEventListener("click", () => { back.hidden = true; if (app.bus && app.bus.emit) app.bus.emit("town:back", {}); });
  root.append(back, card, count, toastEl);
  doc.body.appendChild(root);

  function setPrompt(model) {
    promptModel = model || null;
    card.textContent = "";
    if (!model) { card.hidden = true; delete card.dataset.placeId; delete card.dataset.coming; return; }
    card.dataset.placeId = model.id;
    if (model.coming) card.dataset.coming = ""; else delete card.dataset.coming;
    const action = doc.createElement("span");
    action.className = "hud-action";
    if (model.key) {
      // "E · Read BUILD 3": the key is styled as a badge, the words follow
      const key = doc.createElement("span");
      key.className = "hud-key";
      key.textContent = model.key;
      action.append(key, doc.createTextNode(model.action.slice(model.key.length)));
    } else action.textContent = model.action;
    card.appendChild(action);
    if (model.coming || model.kind === "host") {
      const name = doc.createElement("span");
      name.className = "hud-sub";
      name.textContent = model.label;
      card.insertBefore(name, action);
    }
    if (model.sub) {
      const sub = doc.createElement("span");
      sub.className = "hud-sub";
      sub.textContent = model.sub;
      card.appendChild(sub);
    }
    card.hidden = false;
  }

  /** P3-14: the "Back to town" button shows only far from town (landmarks.js decides). */
  const setFar = (on) => { back.hidden = !on; };
  const devFp = () => /[?&]view=fp(&|$)/.test((win && win.location && win.location.search) || "");
  // the counter and prompt belong to the town; the landing card keeps the screen to itself
  const inLanding = (mode) => mode === "LANDING" && !devFp();
  const hideCount = (mode) => mode !== "WALK" && !(devFp() && mode === "LANDING"); // the Locations button shows in WALK only
  function setProgress(loop, k, m) {
    progress = { loop, k, m };
    count.hidden = hideCount(app.mode && app.mode.current);
  }
  function pull() {
    const p = app.interact && typeof app.interact.progress === "function" ? app.interact.progress() : null;
    if (p) setProgress(p.loop, p.visited, p.total);
  }

  function toast(text, ms = 2600) {
    if (!text) return;
    if (/^Back at the gate/.test(String(text))) back.hidden = true; // the walk home just finished: the button goes with it
    toastEl.textContent = String(text);
    toastEl.hidden = false;
    if (timer && win) win.clearTimeout(timer);
    if (win) timer = win.setTimeout(() => { toastEl.hidden = true; timer = null; }, ms);
  }

  if (win && typeof win.addEventListener === "function") {
    win.addEventListener("logan:visited", pull);
    win.addEventListener("logan:loop", pull);
  }
  // controls and others may emit {toast} on the bus before hud exists
  if (app.bus && typeof app.bus.on === "function") app.bus.on("toast", (e) => toast(e && e.text));
  pull();
  count.hidden = hideCount(app.mode && app.mode.current);
  // the Locations menu (js/ui/locations.js) loads after the button is on screen
  import("./locations.js").then((m) => { app.locations = m.initLocations(app, { win, doc }); }).catch((err) => console.error("locations:", err));
  let hinted = false;
  function hint() {
    if (hinted) return;
    hinted = true;
    let seen = false;
    try { seen = !!(app.store && app.store.get && app.store.get("locHint", false)); if (!seen && app.store && app.store.set) app.store.set("locHint", true); } catch { /* storage blocked: show once per load */ }
    if (!seen) toast(STR.locHint, 7000);
  }

  return {
    el: root,
    setPrompt, setProgress, toast, setFar,
    get prompt() { return promptModel; },
    get progress() { return progress; },
    onMode(next) {
      count.hidden = hideCount(next);
      if (next === "WALK") hint();
      if (next !== "WALK" && app.locations && app.locations.isOpen && app.locations.isOpen()) app.locations.close();
      if (next !== "WALK" && !devFp()) setPrompt(null);
    },
  };
}
