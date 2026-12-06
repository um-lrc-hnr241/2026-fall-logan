// js/ui/sound-dock.js (WP10): the small always-available Mute button, bottom-right (master plan 03).
// A real <button>, last in the tab order (the card and the Skip link come first), never hidden in any mode.
// Text is "Mute" / "Unmute" only; the dot shows data-state = waiting (no sound yet) | playing | muted.
// Class .sound-dock is what archive.css hides inside the reader (embed).
const STYLE_ID = "logan-sound-dock-style";
const CSS = `
.sound-dock { position: fixed; right: 1rem; bottom: 1rem; z-index: 95; font: 400 .95rem/1 Georgia, "Times New Roman", serif; }
.sound-dock button { display: inline-flex; align-items: center; gap: .5rem; padding: .45rem .8rem; border-radius: 4px; cursor: pointer;
  color: #ffd98a; background: rgba(11,16,32,.82); border: 1px solid #ffd98a; font: inherit; }
.sound-dock button:hover { background: #ffd98a; color: #0b1020; }
.sound-dock button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; background: #ffd98a; color: #0b1020; }
.sound-dock i { width: .55rem; height: .55rem; border-radius: 50%; border: 1px solid currentColor; box-sizing: border-box; }
.sound-dock [data-state="playing"] i { background: currentColor; }
.sound-dock [data-state="muted"] i { background: transparent; opacity: .5; }
@media (max-width: 700px), (max-height: 520px) { .sound-dock button { min-height: 40px; box-sizing: border-box; }
  body:has(#locations:not([hidden])) .sound-dock, body:has(#dialogue:not([hidden])) .sound-dock { display: none; } }
@media (prefers-reduced-motion: no-preference) { .sound-dock [data-state="waiting"] i { animation: sound-dock-wait 1.6s ease-in-out infinite; } }
@keyframes sound-dock-wait { 50% { opacity: .25; } }
`;

export function dockLabel(muted) { return muted ? "Unmute" : "Mute"; }
export function dockState(status) { return status.muted ? "muted" : status.playing ? "playing" : "waiting"; }

/** Build the dock for `sound` (createSound handle) inside `doc` and append it to the end of <body>. */
export function mountDock(sound, doc) {
  if (!doc.getElementById(STYLE_ID)) {
    const st = doc.createElement("style");
    st.id = STYLE_ID;
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const wrap = doc.createElement("div");
  wrap.className = "sound-dock";
  const btn = doc.createElement("button");
  btn.type = "button";
  const dot = doc.createElement("i");
  dot.setAttribute("aria-hidden", "true");
  const label = doc.createElement("span");
  btn.append(dot, label);
  wrap.appendChild(btn);
  const paint = (s) => {
    label.textContent = dockLabel(s.muted);
    btn.setAttribute("aria-pressed", s.muted ? "true" : "false");
    btn.dataset.state = dockState(s);
  };
  btn.addEventListener("click", () => sound.toggle());
  const off = sound.subscribe(paint);
  paint(sound.status());
  doc.body.appendChild(wrap);
  return { el: wrap, button: btn, dispose() { off(); wrap.remove(); } };
}
