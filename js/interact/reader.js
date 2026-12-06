// js/interact/reader.js (WP8): the reader overlay = the real archive page in an iframe (?embed=1). Master 3.2 / conv. 12-13.
//   open(id): mode READER (cancels walks, pauses controls), world.pause(), ONE history entry {reader:id}, markVisited,
//             overlay with a focus trap, focus into the iframe.
//   close(): the one exit for Esc, the Close button, postMessage('logan:esc'|'logan:close') and the Back button
//            (Close calls history.back() only when its state is current; Back just lands here).
// The iframe's own navigation uses location.replace (archive.js), so it adds no history. The top window never
// navigates, so the music keeps playing. The shell carries data-reader and data-no-game-keys (sound.js and input.js).
import { STR } from "./strings.js";
import { displaySub } from "./places.js";

const STYLE_ID = "logan-reader-style";
const LOADING_TEXT = "Opening the page\u2026";
// The reader owns the whole viewport (top: 0). While it is open <html data-reader-open> hides the town's top strip
// (index.html: html[data-reader-open] #landing); the Skip link is back in every other mode.
const CSS = `
.reader { position: fixed; left: 0; right: 0; bottom: 0; top: 0; z-index: 90; display: flex; flex-direction: column; background: #0b1020;
  font-family: Georgia, "Times New Roman", serif; }
.reader-bar { display: flex; align-items: center; gap: 1rem; padding: .5rem 1rem; color: #e8e4d8; background: #0b1020; flex: none; }
.reader-title { margin: 0; flex: 1; font-size: 1rem; font-weight: 600; letter-spacing: .08em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reader-link, .reader-close { font: 600 .95rem Georgia, "Times New Roman", serif; color: #ffd98a; background: transparent; border: 1px solid #ffd98a;
  border-radius: 4px; padding: .35rem .7rem; text-decoration: none; cursor: pointer; }
.reader-close { color: #0b1020; background: #ffd98a; }
.reader-close small { font-weight: 400; margin-left: .4rem; opacity: .75; }
.reader-link:hover, .reader-link:focus-visible { background: #ffd98a; color: #0b1020; }
.reader-close:hover { background: #ffe6b0; }
.reader-close:focus-visible, .reader-link:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
.reader-body { position: relative; flex: 1; display: flex; min-height: 0; background: #efe3c8; }
.reader iframe { flex: 1; width: 100%; border: 0; background: #efe3c8; }
.reader-loading { position: absolute; left: 0; right: 0; top: 0; bottom: 0; display: flex; align-items: center; justify-content: center;
  color: #4a3a22; font-size: 1.1rem; letter-spacing: .06em; pointer-events: none; opacity: 1; }
.reader-loading[hidden] { display: none; }
.reader-sentinel { position: absolute; width: 1px; height: 1px; overflow: hidden; opacity: 0; }
`;

/** href + embed=1: any existing embed param replaced, query before the hash, hash kept. */
export function embedHref(href) {
  let hash = "", rest = String(href);
  const i = rest.indexOf("#");
  if (i >= 0) { hash = rest.slice(i); rest = rest.slice(0, i); }
  let query = "";
  const j = rest.indexOf("?");
  if (j >= 0) { query = rest.slice(j + 1); rest = rest.slice(0, j); }
  const parts = query.split("&").filter((x) => x && !x.startsWith("embed="));
  parts.push("embed=1");
  return `${rest}?${parts.join("&")}${hash}`;
}

/** The same page without embed (for "Open as a page"). */
export function pageHref(href) {
  let hash = "", rest = String(href);
  const i = rest.indexOf("#");
  if (i >= 0) { hash = rest.slice(i); rest = rest.slice(0, i); }
  const j = rest.indexOf("?");
  if (j < 0) return rest + hash;
  const parts = rest.slice(j + 1).split("&").filter((x) => x && !x.startsWith("embed="));
  return rest.slice(0, j) + (parts.length ? "?" + parts.join("&") : "") + hash;
}

export function createReader({ app, registry, visited, win, doc, toast }) {
  void toast;
  let open = null; // {id, el, iframe, ...} while the reader is up
  let pendingBack = 0; // history.back() calls we made and have not seen a popstate for yet

  const hasDom = !!(doc && win);
  if (hasDom && !doc.getElementById(STYLE_ID)) {
    const st = doc.createElement("style");
    st.id = STYLE_ID;
    st.textContent = CSS;
    doc.head.appendChild(st);
  }

  // permanent: the echo of our own history.back() arrives after close() has already torn the overlay down
  if (hasDom && typeof win.addEventListener === "function") win.addEventListener("popstate", () => onPopState());

  const close = (opts) => reader.close(opts);

  const frameWin = () => { try { return open && open.iframe.contentWindow; } catch { return null; } };

  function onMessage(e) {
    if (!open) return;
    const d = e.data;
    if (d !== "logan:esc" && d !== "logan:close") return;
    const fw = frameWin();
    if (!fw || e.source !== fw) return; // only our own iframe speaks for the reader
    if (win.location && e.origin && e.origin !== win.location.origin && e.origin !== "null") return;
    close();
  }

  function onPopState() {
    if (pendingBack > 0) { pendingBack--; return; } // the echo of our own history.back()
    if (open) { close({ fromHistory: true }); return; } // the Back button: history already moved, only tear down
    // Forward onto an entry we pushed for a reader that is closed: reopen it in WALK, else drop the dead state
    const st = win.history && win.history.state;
    if (st && typeof st === "object" && st.reader) {
      const canReopen = !app.mode || app.mode.current === "WALK";
      if (!(canReopen && reader.open(st.reader, { fromHistory: true })) && typeof win.history.replaceState === "function") win.history.replaceState(null, "");
    }
  }

  function onFocusIn(e) {
    // focus trap: anything outside the overlay (or its sentinels) goes back to Close
    if (!open) return;
    const t = e.target;
    if (t === open.start) { open.iframe.focus(); return; }
    if (t === open.end) { open.closeBtn.focus(); return; }
    if (t && open.el.contains(t)) return;
    open.closeBtn.focus();
  }

  function build(place) {
    const title = [place.label, displaySub(place)].filter(Boolean).join(" · ");
    const el = doc.createElement("div");
    el.className = "reader";
    el.id = "reader";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", title);
    el.setAttribute("data-reader", place.id);
    el.setAttribute("data-no-game-keys", "");
    const start = doc.createElement("span");
    start.className = "reader-sentinel";
    start.setAttribute("tabindex", "0");
    start.setAttribute("aria-hidden", "true");
    const bar = doc.createElement("div");
    bar.className = "reader-bar";
    const h = doc.createElement("h2");
    h.className = "reader-title";
    h.textContent = title;
    const link = doc.createElement("a");
    link.className = "reader-link";
    link.setAttribute("href", pageHref(place.href));
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener");
    link.textContent = STR.openAsPage;
    const closeBtn = doc.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "reader-close";
    closeBtn.textContent = STR.close;
    const esc = doc.createElement("small");
    esc.textContent = STR.esc;
    closeBtn.appendChild(esc);
    bar.append(h, link, closeBtn);
    const iframe = doc.createElement("iframe");
    iframe.setAttribute("title", title);
    iframe.setAttribute("src", embedHref(place.href));
    const end = doc.createElement("span");
    end.className = "reader-sentinel";
    end.setAttribute("tabindex", "0");
    end.setAttribute("aria-hidden", "true");
    // the page is a separate document that loads after the shell opens: until it does, say so instead of showing bare cream
    const body = doc.createElement("div");
    body.className = "reader-body";
    const loading = doc.createElement("p");
    loading.className = "reader-loading";
    loading.setAttribute("role", "status");
    loading.textContent = LOADING_TEXT;
    body.append(iframe, loading);
    el.append(start, bar, body, end);
    return { el, start, end, closeBtn, iframe, link, loading };
  }

  function onFrameLoad() {
    if (!open) return;
    if (open.loading) open.loading.hidden = true;
    try {
      const w = open.iframe.contentWindow;
      const d = open.iframe.contentDocument;
      // same-origin fallback for Esc (archive.js also posts logan:esc); re-attached for every page the frame shows
      if (d && !d.__loganEsc) { d.__loganEsc = true; d.addEventListener("keydown", (ev) => { if (ev.key === "Escape") close(); }); }
      if (w && typeof w.focus === "function") w.focus();
    } catch { /* cross-origin frame: the postMessage path still works */ }
  }

  const reader = {
      isOpen: () => !!open,
      current: () => (open ? open.id : null),
      element: () => (open ? open.el : null),
      /** Returns true when the reader opened. */
      open(id, opts = {}) {
        const place = registry.get(id);
        if (!hasDom || !place || !place.href || place.status === "coming" || open) return false;
        const mode = app.mode;
        const prevMode = mode ? mode.current : null;
        let usedMode = false;
        if (mode) {
          usedMode = mode.request("READER"); // cancels walks, emits mode:exit/enter, controls.onMode pauses
          if (!usedMode) return false; // not WALK or MAP: refuse (a click-arrival that lost its mode)
        }
        const c = app.controls;
        const wasLook = !!(c && typeof c.lookMode === "function" && c.lookMode());
        if (c && !usedMode) c.pause();
        if (c && usedMode && typeof c.cancelWalk === "function") c.cancelWalk();
        if (app.world && typeof app.world.pause === "function") app.world.pause();
        const opener = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
        if (!opts.fromHistory) win.history.pushState({ reader: id }, "");
        visited.mark(id);
        if (app.world && typeof app.world.setVisited === "function") app.world.setVisited(id);
        if (app.bus) app.bus.emit("place:open", { id, via: opts.via || null });

        const parts = build(place);
        open = { id, via: opts.via || null, ...parts, opener, usedMode, prevMode, wasLook, removeEsc: null };
        parts.closeBtn.addEventListener("click", () => close({ gesture: true }));
        parts.iframe.addEventListener("load", onFrameLoad);
        parts.el.addEventListener("keydown", (e) => {
          // Tab inside the shell (not the frame) wraps at both ends; the sentinels catch focus leaving the frame
          if (e.key !== "Tab") return;
          if (e.shiftKey && doc.activeElement === parts.closeBtn) { e.preventDefault(); parts.iframe.focus(); }
        });
        doc.addEventListener("focusin", onFocusIn);
        win.addEventListener("message", onMessage);
        const input = c && c.input;
        if (input && typeof input.pushEsc === "function") open.removeEsc = input.pushEsc(() => { close(); return true; });
        doc.body.appendChild(parts.el);
        if (doc.documentElement) doc.documentElement.setAttribute("data-reader-open", id);
        parts.iframe.focus();
        return true;
      },
      /** opts: {fromHistory} popstate already moved the history; {fromMode} the mode machine already left READER; {gesture} a click. */
      close(opts = {}) {
        if (!open) return false;
        const r = open;
        open = null;
        doc.removeEventListener("focusin", onFocusIn);
        win.removeEventListener("message", onMessage);
        if (r.removeEsc) r.removeEsc();
        r.el.remove();
        if (doc.documentElement && typeof doc.documentElement.removeAttribute === "function") doc.documentElement.removeAttribute("data-reader-open");
        if (!opts.fromHistory) {
          const st = win.history.state;
          if (st && st.reader === r.id) { pendingBack++; win.history.back(); }
        }
        const c = app.controls;
        if (!opts.fromMode && r.usedMode && app.mode.current === "READER") app.mode.request(r.prevMode); // controls.onMode(WALK) resumes
        else if (c && !r.usedMode && typeof c.resume === "function") c.resume();
        if (app.world && typeof app.world.resume === "function") app.world.resume();
        // focus rule: the opener if it is still on the page, else the canvas
        const target = r.opener && doc.contains(r.opener) ? r.opener : app.three && app.three.canvas;
        if (target && typeof target.focus === "function") target.focus();
        // look mode comes back only from a real click (browsers refuse a re-lock without a gesture); else drag-look stays
        if (r.wasLook && opts.gesture && c && c.input && typeof c.input.handleKeyDown === "function") {
          c.input.handleKeyDown({ code: "KeyL", target: null, repeat: false });
        }
        return true;
      },
  };
  return reader;
}
