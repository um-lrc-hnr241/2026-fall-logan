// js/ui/entry.js (WP10). Pinned signature (master 3.2): app.entry = initEntry(app)
// The landing card: not a modal, sits at the bottom over the live view; Skip and the scene stay reachable.
// Words: the team name comes from data/town.json (top-level `team`, else the gate place label); "Enter the town" and the sound note are
// short factual labels. No team-attributed prose here: a team-written intro line is a TODO (town.json gate.todo).
// Focus (master 3.2): nothing autofocused; Tab order is Skip (header, first in the DOM), then this card's button.
// Enter is itself an eligible gesture, so sound.js has already started the music when the click handler runs.
const STYLE_ID = "logan-entry-style";
const CSS = `
.entry-card { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 60; box-sizing: border-box; pointer-events: none; text-align: center; color: #f3e8cc;
  display: flex; flex-direction: column; align-items: center; padding: clamp(5.5rem, 16.5vh, 12rem) 1rem 0; font-family: Georgia, "Times New Roman", serif; }
.entry-card[hidden] { display: none; }
.entry-card > * { position: relative; }
.entry-card .entry-vig { position: fixed; inset: 0; z-index: 0; pointer-events: none; background:
  radial-gradient(ellipse 120% 90% at 50% 52%, rgba(6,8,20,0) 52%, rgba(6,8,20,.62) 100%), linear-gradient(to bottom, rgba(6,8,20,.55), rgba(6,8,20,0) 34%, rgba(6,8,20,0) 70%, rgba(6,8,20,.5)); }
.entry-card h2 { z-index: 1; margin: .5rem 0 0; font-weight: 400; font-size: clamp(2.5rem, 7.8vw, 6.6rem); line-height: 1.05; letter-spacing: .2em; margin-right: -.2em; text-transform: uppercase; color: #fbefd0;
  text-shadow: 0 0 .5em rgba(255,200,110,.55), 0 0 1.6em rgba(255,150,80,.35), 0 .06em .5em rgba(6,8,20,.85); }
.entry-card button { pointer-events: auto; z-index: 1; margin: clamp(1.6rem, 37vh, 21rem) 0 0; padding: .72rem 2.2rem; font: 600 .95rem Georgia, "Times New Roman", serif; letter-spacing: .26em; text-transform: uppercase; cursor: pointer;
  color: #ffe7b3; background: rgba(11,16,32,.78); border: 1px solid #ffd98a; border-radius: 2px; box-shadow: 0 0 24px -4px rgba(255,200,110,.55), inset 0 0 18px -8px rgba(255,200,110,.6); transition: background .2s, color .2s; }
.entry-card button:hover { background: #ffd98a; color: #0b1020; }
.entry-card button:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
.entry-card p { z-index: 1; margin: .9rem 0 0; font-style: italic; font-size: .9rem; letter-spacing: .04em; color: #d9d0b8; text-shadow: 0 1px 8px rgba(6,8,20,.95); }
@media (max-width: 700px), (max-height: 520px) { .entry-card button { min-height: 44px; } }
.entry-card .entry-phone, .entry-card .entry-anyway { display: none; }
.entry-card .entry-anyway { margin: .6rem 0 0; padding: .2rem .4rem; min-height: 0; font: 400 .9rem Georgia, "Times New Roman", serif; letter-spacing: .02em; text-transform: none; color: #d9d0b8; background: none; border: 0; box-shadow: none; text-decoration: underline; }
.entry-card .entry-anyway:hover { background: none; color: #ffd98a; }
@media (max-width: 700px), (pointer: coarse) and (not (any-pointer: fine)) {
  .entry-card .entry-phone { display: block; font-style: normal; font-size: 1.05rem; color: #ffd98a; margin-top: 1.2rem; max-width: 22rem; padding: .7rem .9rem; background: rgba(11,16,32,.72); border-radius: 6px; }
  .entry-card .entry-anyway { display: inline-block; min-height: 44px; }
  .entry-card .entry-main, .entry-card .entry-note { display: none; }
  .entry-card h2 { letter-spacing: .12em; margin-right: -.12em; }
}
@media (max-height: 520px) { .entry-card { padding-top: 4.2rem; } .entry-card p { display: none; } .entry-card button { margin-top: .8rem; } }
@media (prefers-reduced-motion: reduce) { `;

/** The card's words, from data. Title: town.json `team` ("Team Logan"); the gate label ("LOGAN") only when `team` is
 * missing; "" when there is neither. */
export function cardStrings(town, muted) {
  const gate = town && Array.isArray(town.places) ? town.places.find((p) => p.id === "gate") : null;
  const team = town && typeof town.team === "string" ? town.team.trim() : "";
  return {
    title: team || (gate && gate.label ? String(gate.label) : ""),
    button: "Enter the town",
    phoneNotice: "Built for computers. Please visit on a laptop or desktop.",
    anyway: "Enter anyway",
    note: muted ? "Sound off" : "Sound on · click anywhere or press Enter",
  };
}

export function initEntry(app) {
  if (typeof document === "undefined") return { el: null, button: null, onMode() {} }; // node (contract tests)
  const doc = document;
  if (!doc.getElementById(STYLE_ID)) {
    const st = doc.createElement("style");
    st.id = STYLE_ID;
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const muted = () => !!(app.sound && app.sound.isMuted && app.sound.isMuted());
  const text = cardStrings(app.data && app.data.town, muted());

  const card = doc.createElement("section");
  card.className = "entry-card";
  card.id = "entry-card";
  const parts = [];
  const vig = doc.createElement("div");
  vig.className = "entry-vig";
  vig.setAttribute("aria-hidden", "true");
  parts.push(vig);
  if (text.title) {
    const h = doc.createElement("h2");
    h.id = "entry-title";
    h.textContent = text.title;
    card.setAttribute("aria-labelledby", h.id);
    parts.push(h);
  }
  // TODO(team): one-line intro in the team's own words goes here (town.json gate.todo). Nothing is invented.
  const go = doc.createElement("button");
  go.type = "button";
  go.textContent = text.button;
  go.className = "entry-main";
  const note = doc.createElement("p");
  note.className = "entry-note";
  note.textContent = text.note;
  const phone = doc.createElement("p");
  phone.className = "entry-phone";
  phone.id = "entry-phone-notice";
  phone.textContent = text.phoneNotice;
  const anyway = doc.createElement("button");
  anyway.type = "button";
  anyway.className = "entry-anyway";
  anyway.textContent = text.anyway;
  parts.push(go, note, phone, anyway);
  card.append(...parts);

  // Document order: header (Skip) < card < dock, so Tab goes Skip, Enter, Mute.
  const anchor = doc.getElementById("landing");
  if (anchor && anchor.parentNode) anchor.after(card);
  else {
    const dock = doc.querySelector(".sound-dock");
    if (dock && dock.parentNode) dock.parentNode.insertBefore(card, dock); else doc.body.appendChild(card);
  }

  let entering = false;
  const enter = () => {
    if (entering || !app.mode || app.mode.current !== "LANDING") return;
    entering = true;
    // The music gesture already happened (capture listener on keydown/pointerdown). Mode machine owns the flight.
    if (!app.mode.request("FLY_IN")) entering = false;
  };
  go.addEventListener("click", enter);
  anyway.addEventListener("click", enter);

  // "Click anywhere or press Enter": a click on the scene, or Enter/Space away from any control, enters like the button.
  // Not on phones (a tap there must not skip the notice). Buttons, links and the sound dock keep their own behaviour.
  const isPhone = () => !!(doc.defaultView && doc.defaultView.matchMedia &&
    doc.defaultView.matchMedia("(max-width: 700px), (pointer: coarse) and (not (any-pointer: fine))").matches);
  const CONTROLS = "a, button, input, select, textarea, summary, [role=button], [contenteditable], .sound-dock, [data-skip], [data-reader], #landing";
  const onControl = (t) => !!(t && t.closest && t.closest(CONTROLS));
  doc.addEventListener("click", (e) => {
    if (!app.mode || app.mode.current !== "LANDING" || isPhone()) return;
    if (onControl(e.target) && !(card.contains(e.target) && e.target === card)) return;
    enter();
  });
  doc.addEventListener("keydown", (e) => {
    if (!app.mode || app.mode.current !== "LANDING" || isPhone()) return;
    if (e.key !== "Enter" && e.key !== " " && e.code !== "Space") return;
    if (e.altKey || e.ctrlKey || e.metaKey || onControl(e.target)) return;
    e.preventDefault();
    enter();
  });

  const repaint = () => { note.textContent = cardStrings(app.data && app.data.town, muted()).note; };
  if (app.sound && typeof app.sound.subscribe === "function") app.sound.subscribe(repaint);

  return {
    el: card,
    button: go,
    onMode(next, prev) {
      void prev;
      card.hidden = next !== "LANDING";
      if (next === "LANDING") entering = false;
    },
  };
}
