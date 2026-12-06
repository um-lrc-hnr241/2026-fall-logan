// js/dialogue/panel.js (P3-06): the dialogue card. createPanel({doc, reduced(), onChoose(i), onClose()}) ->
//   {el, open(name), showView(view), showFarewell(text), tick(dt), finishLine(), hide(), isOpen(), state(), key(e)}
// Bottom-centre dark card (same palette as the name cards and help card, Spectral). Text types at CPS characters per second;
// any key or a click on the card finishes the line. Reduced motion: whole text at once. Replies are real <button>s in an <ol>
// (keys 1-4 are shortcuts). role=dialog, Tab trapped inside, aria-live carries the full line once per node.
import { syncOpenClasses } from "../ui/open-classes.js";
export const CPS = 45;
export const FAREWELL_HOLD = 1.5; // s a finished farewell stays before the panel closes by itself
const FONT_URL = "archive/fonts/spectral-500.woff2";
const CSS = `
@font-face { font-family: "Spectral NT"; src: url("${FONT_URL}") format("woff2"); font-weight: 500; font-style: normal; font-display: swap; }
#dialogue { position: fixed; left: 50%; bottom: 1.4rem; transform: translateX(-50%); box-sizing: border-box; width: min(46rem, calc(100vw - 2rem)); max-height: 60vh; overflow: auto;
  padding: .8rem 1.1rem 1rem; font: 500 17px/1.45 "Spectral NT", Georgia, "Times New Roman", serif; color: #f3e6c8; text-shadow: 0 1px 2px #000;
  background: rgba(20,14,10,.92); border: 1px solid rgba(255,192,98,.4); border-radius: 6px; }
#dialogue[hidden] { display: none; }
#dialogue:focus { outline: none; }
#dialogue .dlg-plate { display: flex; align-items: center; gap: .55rem; padding-bottom: .35rem; margin-bottom: .5rem; border-bottom: 1px solid rgba(255,192,98,.45); }
#dialogue .dlg-chip { width: .7rem; height: .7rem; border-radius: 50%; background: #ffd98a; flex: none; }
#dialogue #dlg-name { font-size: .85rem; letter-spacing: .14em; text-transform: uppercase; color: #ffd98a; }
#dialogue .dlg-text p { margin: 0 0 .5rem; min-height: 0; }
#dialogue .dlg-text .dlg-narr { font-style: italic; color: #e0c68e; }
#dialogue .dlg-text p:empty { display: none; }
#dialogue .sr-only { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
#dialogue ol { list-style: none; margin: .4rem 0 0; padding: 0; display: grid; gap: .3rem; }
#dialogue ol[hidden] { display: none; }
#dialogue button { display: flex; align-items: baseline; gap: .6rem; width: 100%; min-height: 44px; box-sizing: border-box; padding: .35rem .7rem; text-align: left; cursor: pointer;
  font: inherit; color: #f3e6c8; background: rgba(255,192,98,.08); border: 1px solid rgba(255,192,98,.35); border-radius: 4px; }
#dialogue button:hover { background: rgba(255,192,98,.22); border-color: #ffd98a; }
#dialogue button:focus-visible { outline: 2px solid #ffd98a; outline-offset: 2px; }
#dialogue .dlg-key { flex: none; min-width: 1.4em; text-align: center; font-size: .85em; color: #ffd98a; border: 1px solid rgba(255,217,138,.7); border-radius: 4px; background: rgba(255,217,138,.12); }
#dialogue .dlg-tag { margin-left: auto; flex: none; font-size: .75em; letter-spacing: .1em; text-transform: uppercase; color: #e0c68e; }
#dialogue .dlg-quote { margin: 0 0 .55rem; padding-left: .7rem; border-left: 2px solid rgba(255,192,98,.45); }
#dialogue .dlg-quote[hidden], #dialogue .dlg-echo[hidden] { display: none; }
#dialogue .dlg-quote-text { margin: 0; font-style: italic; color: #e8d6ae; }
#dialogue .dlg-quote-src { display: block; margin-top: .1rem; font-size: .7rem; letter-spacing: .12em; text-transform: uppercase; color: #ffd98a; }
#dialogue .dlg-echo { margin: 0 0 .4rem; font-size: .7rem; letter-spacing: .12em; text-transform: uppercase; color: #e0c68e; }
#dialogue .dlg-note { margin: .6rem 0 0; padding-top: .4rem; border-top: 1px solid rgba(255,192,98,.25); font-size: .78rem; line-height: 1.35; color: #cdb98f; }
@media (prefers-reduced-motion: no-preference) { #dialogue { animation: dlg-in .15s ease-out; } }
@keyframes dlg-in { from { opacity: 0; } to { opacity: 1; } }
`;
const el = (doc, tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/** "build-3" -> "Build 3" */
export const openLabel = (id) => String(id).replace(/^build-(\d+)$/, "Build $1");

/** The source line under an overhead quote: "S1E3 The Stray", or "Dolores, as Wyatt · S2E3 Virtù e Fortuna". "own"/empty -> "". */
export const quoteSource = (meta) => (!meta || !meta.overhead || !meta.overheadSrc || meta.overheadSrc === "own" ? "" : (meta.overheadBy ? `${meta.overheadBy} · ` : "") + meta.overheadSrc);
export const noteText = (name) => `Lines with an episode tag are quoted from the show. Everything else is written for this site in ${name}\u2019s voice.`;

export function createPanel({ doc, reduced = () => false, onChoose = () => {}, onClose = () => {} }) {
  if (!doc.getElementById("dialogue-style")) {
    const st = el(doc, "style"); st.id = "dialogue-style"; st.textContent = CSS; doc.head.appendChild(st);
  }
  const root = el(doc, "div"); root.id = "dialogue"; root.hidden = true; root.tabIndex = -1;
  root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-labelledby", "dlg-name"); root.setAttribute("aria-describedby", "dlg-line");
  const plate = el(doc, "div", "dlg-plate"); const chip = el(doc, "span", "dlg-chip"); chip.setAttribute("aria-hidden", "true");
  const nameEl = el(doc, "span"); nameEl.id = "dlg-name"; plate.append(chip, nameEl);
  const quoteEl = el(doc, "blockquote", "dlg-quote"); quoteEl.hidden = true;
  const quoteText = el(doc, "p", "dlg-quote-text"); const quoteSrc = el(doc, "cite", "dlg-quote-src"); quoteEl.append(quoteText, quoteSrc);
  const echoEl = el(doc, "p", "dlg-echo"); echoEl.hidden = true;
  const noteEl = el(doc, "p", "dlg-note");
  const textEl = el(doc, "div", "dlg-text"); textEl.setAttribute("aria-hidden", "true"); // the typed copy; the live copy below is what is spoken
  const live = el(doc, "div", "sr-only"); live.id = "dlg-line"; live.setAttribute("aria-live", "polite");
  const list = el(doc, "ol"); list.hidden = true;
  root.append(plate, quoteEl, echoEl, textEl, live, list, noteEl);

  let isOpen = false, kind = "node", blocks = [], total = 0, shown = 0, acc = 0, replies = [], hold = 0, byKey = false, name = "";
  const typing = () => shown < total;

  function paint() {
    let left = shown;
    for (const b of blocks) { const n = Math.max(0, Math.min(b.text.length, left)); left -= n; const t = b.text.slice(0, n); if (b.el.textContent !== t) b.el.textContent = t; }
  }
  function setText(parts, spoken) {
    textEl.textContent = ""; blocks = []; total = 0;
    for (const p of parts) { const e = el(doc, "p", p.cls); textEl.appendChild(e); blocks.push({ el: e, text: p.text }); total += p.text.length; }
    live.textContent = "";
    live.textContent = `${name} says: ${spoken}`; // set whole so a screen reader speaks the line once
    shown = reduced() ? total : 0; acc = 0; byKey = false; paint();
  }
  function showReplies(items) {
    list.textContent = ""; replies = items;
    items.forEach((r, i) => {
      const li = el(doc, "li"); const b = el(doc, "button", null); b.type = "button"; b.dataset.i = String(i); b.setAttribute("aria-keyshortcuts", String(i + 1));
      b.append(el(doc, "span", "dlg-key", String(i + 1)), el(doc, "span", "dlg-label", r.label));
      if (r.tag) b.append(el(doc, "span", "dlg-tag", r.tag));
      b.addEventListener("click", () => r.run());
      li.appendChild(b); list.appendChild(li);
    });
  }
  function settle() { // the line is complete: replies show; focus moves to the first only when the line finished by itself
    list.hidden = replies.length === 0;
    if (!byKey) { const b = list.querySelector("button"); if (b) b.focus({ preventScroll: true }); }
    if (kind === "farewell") hold = FAREWELL_HOLD;
  }
  function finishLine(viaKey = true) {
    if (!typing()) return false;
    shown = total; byKey = viaKey; paint(); settle(); return true;
  }

  const panel = {
    el: root,
    isOpen: () => isOpen,
    open(who, meta) {
      name = who; nameEl.textContent = who; noteEl.textContent = noteText(who);
      const src = quoteSource(meta); quoteEl.hidden = !src; quoteText.textContent = src ? `\u201c${meta.overhead}\u201d` : ""; quoteSrc.textContent = src; echoEl.hidden = true; root.hidden = false; syncOpenClasses(doc);; isOpen = true; kind = "node"; list.hidden = true; list.textContent = ""; replies = [];
      root.focus({ preventScroll: true });
    },
    /** view: engine view {beats[{kind,who?,text}], replies[{i,text,open}]} */
    showView(view, echo) {
      kind = "node"; hold = 0; echoEl.hidden = !echo; echoEl.textContent = echo ? `echoes ${echo}` : "";
      const parts = view.beats.map((b) => (b.kind === "say" ? { cls: "dlg-say", text: `“${b.text}”` } : { cls: "dlg-narr", text: b.text }));
      setText(parts, view.beats.map((b) => b.text).join(" "));
      showReplies(view.replies.map((r) => ({ label: r.text === "(leave)" ? "Leave" : r.text, tag: r.open ? `Read ${openLabel(r.open)}` : null, run: () => onChoose(r.i) })));
      list.hidden = true;
      if (!typing()) settle(); else root.focus({ preventScroll: true });
    },
    showFarewell(text) {
      kind = "farewell"; echoEl.hidden = true;
      setText([{ cls: "dlg-say", text: `“${text}”` }], text);
      showReplies([{ label: "Goodbye", tag: null, run: () => onClose() }]);
      list.hidden = true; hold = 0;
      if (!typing()) settle();
    },
    tick(dt) {
      if (!isOpen) return;
      if (typing()) {
        acc += dt * CPS; const n = Math.floor(acc); acc -= n;
        if (n > 0) { shown = Math.min(total, shown + n); paint(); if (!typing()) { byKey = false; settle(); } }
      } else if (kind === "farewell" && hold > 0) { hold -= dt; if (hold <= 0) onClose(); }
    },
    finishLine,
    hide() { isOpen = false; root.hidden = true; syncOpenClasses(doc); list.textContent = ""; live.textContent = ""; },
    /** Panel-level key handling (called by index.js before anything else sees the key). Returns true when it used the key. */
    key(e) {
      if (!isOpen) return false;
      if (e.code === "Tab") { // focus trap
        const f = [...root.querySelectorAll("button")].filter((b) => !b.closest("[hidden]"));
        if (!f.length) { e.preventDefault(); root.focus({ preventScroll: true }); return true; }
        const i = f.indexOf(doc.activeElement);
        const next = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i < 0 || i === f.length - 1 ? 0 : i + 1);
        e.preventDefault(); f[next].focus({ preventScroll: true }); return true;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      if (typing()) { if (e.code === "Escape") return false; e.preventDefault(); finishLine(true); return true; } // any key finishes the line
      if (kind === "farewell" && (e.code === "Space" || e.code === "Enter")) { e.preventDefault(); onClose(); return true; }
      const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code || "");
      if (m && list.hidden === false) { const b = list.querySelectorAll("button")[Number(m[1]) - 1]; if (b) { e.preventDefault(); b.click(); return true; } }
      return false;
    },
    state() {
      return { open: isOpen, kind, typing: typing(), shown, total, name, text: blocks.map((b) => b.text).join(" "), visibleText: textEl.textContent, live: live.textContent,
        quote: quoteEl.hidden ? "" : quoteText.textContent, quoteSrc: quoteEl.hidden ? "" : quoteSrc.textContent, echo: echoEl.hidden ? "" : echoEl.textContent, note: noteEl.textContent,
        replies: replies.map((r) => r.label), repliesShown: !list.hidden, focus: doc.activeElement && (doc.activeElement.id || doc.activeElement.className || doc.activeElement.tagName) };
    },
  };
  textEl.addEventListener("click", () => finishLine(true));
  return panel;
}
