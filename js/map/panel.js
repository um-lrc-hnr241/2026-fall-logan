// js/map/panel.js (WP11): the map's DOM. The Places panel (left, collapsible; the keyboard and screen-reader path),
// the place card (anchored near the click or the panel button) and the "You are here" label. Styles: index.html.
// Pure DOM: no three.js. Everything sits in #map, which is hidden outside MAP.
import { STR, placeName, placeDetail, canRead, orderPlaces } from "./strings.js";

const el = (doc, tag, props = {}, kids = []) => {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "text") e.textContent = v;
    else if (k === "class") e.className = v;
    else if (k.startsWith("data-") || k.startsWith("aria-") || k === "role" || k === "tabindex" || k === "type") e.setAttribute(k, v);
    else e[k] = v;
  }
  for (const c of kids) if (c) e.appendChild(c);
  return e;
};

/**
 * on: {select(id, anchor), walk(id), read(id), back(), closeCard()}. anchor = {x, y} in CSS px or an element.
 * Returns {root, show(on), setVisited(set), openCard(place, anchor), closeCard(), cardId, setHere(x, y, shown), focusHeading()}.
 */
export function createMapUI(doc, places, on) {
  const ordered = orderPlaces(places);
  const root = el(doc, "div", { id: "map", "data-state": "closed", "data-flight": "0" });
  root.hidden = true;

  // ---- Places panel ----
  const heading = el(doc, "h2", { id: "map-heading", text: STR.heading, tabindex: "-1" });
  const toggle = el(doc, "button", { type: "button", class: "map-toggle", "aria-expanded": "true", "aria-controls": "map-list", text: STR.hide });
  const list = el(doc, "ul", { id: "map-list" });
  const buttons = new Map();
  for (const p of ordered) {
    const b = el(doc, "button", { type: "button", "data-place": p.id, "data-visited": "0", "data-status": p.status || "open" });
    const name = el(doc, "span", { class: "map-name", text: placeName(p) });
    const tick = el(doc, "span", { class: "map-tick", text: STR.visited });
    tick.hidden = true;
    b.append(name, tick);
    b.addEventListener("click", () => on.select(p.id, b));
    b.addEventListener("focus", () => { if (on.highlight) on.highlight(p.id); });
    buttons.set(p.id, { b, tick });
    list.appendChild(el(doc, "li", {}, [b]));
  }
  const back = el(doc, "button", { type: "button", class: "map-back", text: STR.back });
  back.addEventListener("click", () => on.back());
  const hint = el(doc, "p", { class: "map-hint", text: STR.hint });
  const panel = el(doc, "nav", { id: "map-panel", "aria-labelledby": "map-heading" }, [
    el(doc, "div", { class: "map-head" }, [heading, toggle]), list, back, hint,
  ]);
  const setOpen = (open) => {
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.textContent = open ? STR.hide : STR.show;
    list.hidden = !open;
    hint.hidden = !open;
    panel.dataset.collapsed = open ? "0" : "1";
  };
  toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"));
  // Phones: the list starts collapsed so it does not cover the markers on the table (Show list opens it).
  // The collapsed panel also hides the people list region.js adds, so it stays a short strip (Places header, Region, Back).
  const css = el(doc, "style", { text: "@media (max-width: 700px) { #map-panel[data-collapsed=\"1\"] #map-people { display: none !important; } }" });
  root.appendChild(css);
  const win0 = doc.defaultView;
  if (win0 && typeof win0.matchMedia === "function" && win0.matchMedia("(max-width: 700px)").matches) setOpen(false);

  // ---- card ----
  const cTitle = el(doc, "h3", { id: "map-card-title" });
  const cDetail = el(doc, "p", { class: "map-card-detail" });
  const cState = el(doc, "p", { class: "map-card-state" });
  const bWalk = el(doc, "button", { type: "button", "data-act": "walk", text: STR.walk });
  const bRead = el(doc, "button", { type: "button", "data-act": "read", text: STR.read });
  const bClose = el(doc, "button", { type: "button", class: "map-card-x", "data-act": "close", "aria-label": STR.close, text: "×" });
  const card = el(doc, "section", { id: "map-card", "aria-labelledby": "map-card-title" }, [
    bClose, cTitle, cDetail, cState, el(doc, "div", { class: "map-card-acts" }, [bRead, bWalk]),
  ]);
  card.hidden = true;
  let cardId = null;
  let opener = null; // the panel button the card came from (focus goes back to it on close)
  bWalk.addEventListener("click", () => { if (cardId) on.walk(cardId); });
  bRead.addEventListener("click", () => { if (cardId) on.read(cardId); });
  bClose.addEventListener("click", () => on.closeCard());

  const here = el(doc, "div", { id: "map-here", text: STR.here, "aria-hidden": "true" });
  here.hidden = true;

  root.append(panel, card, here);
  (doc.body || doc.documentElement).appendChild(root);

  let visited = new Set();
  const ui = {
    root, panel, card, here, heading, buttons,
    get cardId() { return cardId; },
    show(v) { root.hidden = !v; if (!v) { ui.closeCard(); here.hidden = true; } },
    setState(name, flying) { root.dataset.state = name; root.dataset.flight = flying ? "1" : "0"; },
    setVisited(set) {
      visited = new Set(set);
      for (const [id, { b, tick }] of buttons) {
        const v = visited.has(id);
        b.dataset.visited = v ? "1" : "0";
        tick.hidden = !v;
      }
      if (cardId) cState.textContent = stateText(places.find((p) => p.id === cardId));
    },
    openCard(p, anchor) {
      cardId = p.id;
      card.dataset.place = p.id;
      cTitle.textContent = placeName(p);
      cDetail.textContent = placeDetail(p);
      cDetail.hidden = !cDetail.textContent;
      cState.textContent = stateText(p);
      cState.hidden = !cState.textContent;
      bRead.hidden = !canRead(p);
      bRead.textContent = p.kind === "host" ? STR.member : STR.read;
      card.hidden = false;
      opener = anchor && typeof anchor.getBoundingClientRect === "function" ? anchor : (buttons.get(p.id) || {}).b || null;
      place(anchor);
      for (const [id, { b }] of buttons) b.setAttribute("aria-current", id === p.id ? "true" : "false");
    },
    /** restoreFocus (default true): if focus is inside the card, hand it back to the opening panel button. */
    closeCard(restoreFocus = true) {
      if (!cardId) return;
      const had = !!doc.activeElement && typeof card.contains === "function" && card.contains(doc.activeElement);
      cardId = null;
      card.hidden = true;
      if (had && restoreFocus && !root.hidden) (opener && opener.isConnected !== false ? opener : heading).focus({ preventScroll: true });
      opener = null;
      delete card.dataset.place;
      for (const { b } of buttons.values()) b.setAttribute("aria-current", "false");
    },
    /** Focus the first action on the card (keyboard path). */
    focusCard() { const b = !bRead.hidden ? bRead : bWalk; b.focus({ preventScroll: true }); },
    setHere(x, y, shown) {
      here.hidden = !shown;
      if (shown) here.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    },
    focusHeading() { heading.focus({ preventScroll: true }); },
    dispose() { root.remove(); },
  };
  function stateText(p) {
    if (!p) return "";
    if (!canRead(p)) return STR.notPosted;
    return visited.has(p.id) ? STR.visited : "";
  }
  function place(anchor) {
    const W = (doc.defaultView && doc.defaultView.innerWidth) || 1280, H = (doc.defaultView && doc.defaultView.innerHeight) || 800;
    let x = W / 2, y = H / 2;
    if (anchor && typeof anchor.getBoundingClientRect === "function") {
      const r = anchor.getBoundingClientRect();
      x = r.right + 14; y = r.top - 8;
    } else if (anchor && typeof anchor.x === "number") {
      x = anchor.x + 18; y = anchor.y - 20;
    }
    const cw = card.offsetWidth || 260, ch = card.offsetHeight || 160;
    if (x + cw > W - 12) x = Math.max(12, (anchor && typeof anchor.x === "number" ? anchor.x - 18 - cw : W - 12 - cw));
    y = Math.min(Math.max(12, y), H - ch - 12);
    card.style.left = Math.round(x) + "px";
    card.style.top = Math.round(y) + "px";
  }
  ui.setVisited(visited);
  return ui;
}
