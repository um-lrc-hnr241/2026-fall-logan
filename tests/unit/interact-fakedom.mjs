// Minimal DOM + window for node tests of the reader and HUD (not a test file: the npm glob only runs *.test.mjs).
class Node_ {
  constructor(tag, doc) { this.tagName = tag.toUpperCase(); this.doc = doc; this.children = []; this.parent = null; this.attrs = {}; this.listeners = {}; this.dataset = {}; this.hidden = false; this.className = ""; this.id = ""; this._text = ""; this.type = ""; }
  get textContent() { return this.tagName === "#TEXT" ? this._text : this.children.map((c) => c.textContent).join(""); }
  set textContent(v) {
    if (this.tagName === "#TEXT") { this._text = String(v); return; }
    this.children.forEach((c) => { c.parent = null; }); this.children = [];
    if (String(v) !== "") { const t = new Node_("#text", this.doc); t._text = String(v); this.appendChild(t); }
  }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "id") this.id = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  appendChild(c) { if (c.parent) c.remove(); c.parent = this; this.children.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(c)); }
  insertBefore(c, ref) { if (c.parent) c.remove(); c.parent = this; const i = this.children.indexOf(ref); this.children.splice(i < 0 ? this.children.length : i, 0, c); return c; }
  remove() {
    if (this.doc.activeElement && this.contains(this.doc.activeElement)) this.doc.activeElement = this.doc.body;
    if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  }
  contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; }
  addEventListener(t, fn) { (this.listeners[t] ||= new Set()).add(fn); }
  removeEventListener(t, fn) { if (this.listeners[t]) this.listeners[t].delete(fn); }
  dispatch(type, ev = {}) {
    ev.type = type; if (!ev.target) ev.target = this; ev.preventDefault ||= () => { ev.defaultPrevented = true; };
    for (let x = this; x; x = x.parent) for (const fn of [...(x.listeners[type] || [])]) fn(ev);
    for (const fn of [...(this.doc.listeners[type] || [])]) fn(ev);
    return ev;
  }
  focus() { this.doc.activeElement = this; this.dispatch("focusin"); }
  find(pred) { if (pred(this)) return this; for (const c of this.children) { const r = c.find(pred); if (r) return r; } return null; }
  findAll(pred, out = []) { if (pred(this)) out.push(this); this.children.forEach((c) => c.findAll(pred, out)); return out; }
}

export function makeDoc() {
  const doc = { listeners: {}, activeElement: null };
  doc.head = new Node_("head", doc);
  doc.body = new Node_("body", doc);
  doc.documentElement = new Node_("html", doc);
  doc.documentElement.removeAttribute = (k) => { delete doc.documentElement.attrs[k]; };
  doc.activeElement = doc.body;
  doc.createElement = (t) => {
    const n = new Node_(t, doc);
    if (t === "iframe") { n.contentWindow = { focus() { n.framefocused = true; } }; n.contentDocument = { listeners: {}, addEventListener(t2, fn) { (this.listeners[t2] ||= []).push(fn); } }; }
    return n;
  };
  doc.createTextNode = (s) => { const n = new Node_("#text", doc); n._text = s; return n; };
  doc.getElementById = (id) => doc.head.find((n) => n.id === id) || doc.body.find((n) => n.id === id);
  doc.contains = (n) => doc.body.contains(n) || doc.head.contains(n);
  doc.addEventListener = (t, fn) => { (doc.listeners[t] ||= new Set()).add(fn); };
  doc.removeEventListener = (t, fn) => { if (doc.listeners[t]) doc.listeners[t].delete(fn); };
  return doc;
}

export function makeWin(search = "") {
  const win = new EventTarget();
  win.location = { search, origin: "http://127.0.0.1:1" };
  const entries = [{ state: null }];
  let idx = 0;
  win.history = {
    get length() { return entries.length; },
    get state() { return entries[idx].state; },
    pushState(state) { entries.length = idx + 1; entries.push({ state }); idx++; },
    replaceState(state) { entries[idx] = { state }; },
    forward() { if (idx < entries.length - 1) { idx++; win.dispatchEvent(new Event("popstate")); } },
    back() { if (idx > 0) { idx--; win.dispatchEvent(new Event("popstate")); } },
  };
  win.timers = [];
  win.setTimeout = (fn, ms) => { win.timers.push({ fn, ms }); return win.timers.length; };
  win.clearTimeout = () => {};
  win.message = (data, source, origin = win.location.origin) => { const e = new Event("message"); e.data = data; e.source = source; e.origin = origin; win.dispatchEvent(e); };
  return win;
}
