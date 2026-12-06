// js/ui/card.js (P3-14): the landmark info card. Dark translucent card in the style of the help card and name cards (Spectral NT,
// inline CSS, no external fonts). Not modal: it never takes focus, so you can keep walking. Closes on Esc (through the input router),
// on its Close button, and when landmarks.js sees you walk away. open({id, title, body}) -> true. Body: paragraphs split on blank lines.
import { syncOpenClasses } from "./open-classes.js";
const STYLE_ID = "logan-lmcard-style";
export const CARD_Z = 48;
const CSS = `
#lm-card { position: fixed; left: 50%; top: 16%; transform: translateX(-50%); box-sizing: border-box; width: min(26rem, calc(100vw - 2rem)); max-height: 60vh; overflow: auto;
  padding: .8rem 1rem .9rem; background: rgba(20,14,10,.94); border: 1px solid rgba(255,192,98,.4); border-radius: 4px; pointer-events: auto;
  font: 500 15px/1.4 "Spectral NT", Georgia, "Times New Roman", serif; color: #f3e6c8; text-shadow: 0 1px 2px #000; }
#lm-card[hidden] { display: none; }
#lm-card h2 { margin: 0 0 .5rem; font: inherit; font-size: 1.1rem; letter-spacing: .08em; text-transform: uppercase; color: #ffd98a; }
#lm-card p { margin: 0 0 .55rem; }
#lm-card .lm-foot { display: flex; justify-content: space-between; align-items: center; margin-top: .4rem; font-size: .85em; color: #e0c68e; }
#lm-card kbd { display: inline-block; min-width: 1.5em; padding: 0 .35em; text-align: center; font: inherit; color: #ffd98a; border: 1px solid rgba(255,217,138,.7); border-radius: 4px; background: rgba(255,217,138,.12); }
#lm-card button { font: inherit; cursor: pointer; padding: .15rem .6rem; color: #ffd98a; background: rgba(20,14,10,.78); border: 1px solid rgba(255,192,98,.4); border-radius: 4px; }
#lm-card button:hover { background: rgba(255,192,98,.2); }
@media (max-width: 700px), (max-height: 520px) { #lm-card button { min-height: 40px; } #lm-card { max-height: calc(100vh - 5.5rem); top: 4.5rem; max-height: calc(100dvh - 5.5rem); } }
@media (prefers-reduced-motion: no-preference) { #lm-card { animation: lm-in .12s ease-out; } }
@keyframes lm-in { from { opacity: 0; } to { opacity: 1; } }
`;

export function createCard({ doc, ui, input } = {}) {
  let cur = null, removeEsc = null, el = null, title = null, body = null;
  const state = () => ({ open: !!cur, id: cur ? cur.id : null, title: cur ? cur.title : null });
  if (doc) {
    if (!doc.getElementById(STYLE_ID)) { const st = doc.createElement("style"); st.id = STYLE_ID; st.textContent = CSS; doc.head.appendChild(st); }
    el = doc.createElement("div");
    el.id = "lm-card";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-labelledby", "lm-card-title");
    title = doc.createElement("h2");
    title.id = "lm-card-title";
    body = doc.createElement("div");
    const foot = doc.createElement("div");
    foot.className = "lm-foot";
    const hint = doc.createElement("span");
    const k = doc.createElement("kbd");
    k.textContent = "Esc";
    hint.append(k, doc.createTextNode(" to close"));
    const x = doc.createElement("button");
    x.type = "button";
    x.textContent = "Close";
    x.addEventListener("click", () => close());
    foot.append(hint, x);
    el.append(title, body, foot);
    if (ui && ui.mount) ui.mount("landmarkCard", el, { z: CARD_Z }); else doc.body.appendChild(el);
  }
  function open(c) {
    if (!c) return false;
    close();
    cur = { id: c.id || null, title: String(c.title || "") };
    if (el) {
      title.textContent = cur.title;
      body.textContent = "";
      for (const para of String(c.body || "").split(/\n\s*\n/)) if (para.trim()) { const p = doc.createElement("p"); p.textContent = para.trim(); body.appendChild(p); }
      el.hidden = false;
      syncOpenClasses(doc);
    }
    if (input && input.pushEsc) removeEsc = input.pushEsc(() => { close(); return true; });
    return true;
  }
  function close() {
    if (removeEsc) { removeEsc(); removeEsc = null; }
    if (el) { el.hidden = true; syncOpenClasses(doc); }
    const was = !!cur;
    cur = null;
    return was;
  }
  return { open, close, isOpen: () => !!cur, state, el };
}
