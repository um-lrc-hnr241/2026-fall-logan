// js/ui/entry.js (WP10). Pinned signature (master 3.2): app.entry = initEntry(app)
// The landing card: not a modal, sits at the bottom over the live view; Skip and the scene stay reachable.
// Words: the team name comes from data/town.json (top-level `team`, else the gate place label); "Enter the town" and the sound note are
// short factual labels. No team-attributed prose here: a team-written intro line is a TODO (town.json gate.todo).
// Focus (master 3.2): nothing autofocused; Tab order is Skip (header, first in the DOM), then this card's button.
// Enter is itself an eligible gesture, so sound.js has already started the music when the click handler runs.
const STYLE_ID = "logan-entry-style";
const CSS = `
.entry-card { position: fixed; left: 50%; bottom: 4.5rem; transform: translateX(-50%); z-index: 60; width: min(92vw, 26rem); box-sizing: border-box;
  padding: 1.1rem 1.4rem 1rem; text-align: center; color: #e8e4d8; background: rgba(11,16,32,.84); border: 1px solid rgba(255,217,138,.55);
  border-radius: 8px; box-shadow: 0 14px 40px -12px rgba(0,0,0,.7); font-family: Georgia, "Times New Roman", serif; }
.entry-card[hidden] { display: none; }
.entry-card h2 { margin: 0; font-weight: 600; font-size: clamp(1.6rem, 5vw, 2.4rem); letter-spacing: .06em; color: #ffd98a; }
.entry-card button { margin: .9rem 0 0; padding: .6rem 1.6rem; font: 600 1.05rem Georgia, "Times New Roman", serif; cursor: pointer;
  color: #0b1020; background: #ffd98a; border: 0; border-radius: 4px; }
.entry-card button:hover { background: #ffe6b0; }
.entry-card button:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
.entry-card p { margin: .8rem 0 0; font-style: italic; font-size: .92rem; color: #c9c2ae; }
@media (max-width: 700px), (max-height: 520px) { .entry-card button { min-height: 44px; } }
.entry-card .entry-phone, .entry-card .entry-anyway { display: none; }
.entry-card .entry-anyway { margin: .6rem 0 0; padding: .2rem .4rem; min-height: 0; font: 400 .9rem Georgia, "Times New Roman", serif; color: #c9c2ae; background: none; text-decoration: underline; }
.entry-card .entry-anyway:hover { background: none; color: #ffd98a; }
@media (max-width: 700px), (pointer: coarse) and (not (any-pointer: fine)) {
  .entry-card .entry-phone { display: block; font-style: normal; font-size: 1.05rem; color: #ffd98a; margin-top: .7rem; }
  .entry-card .entry-anyway { display: inline-block; min-height: 44px; }
  .entry-card .entry-main, .entry-card .entry-note { display: none; }
}
@media (max-height: 520px) { .entry-card { bottom: 3rem; padding: .7rem 1rem; } .entry-card p { display: none; } }
`;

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
