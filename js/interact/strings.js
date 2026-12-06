// js/interact/strings.js (WP8): every visitor-facing string the interaction layer and HUD add, in one place.
// All are factual-ui (labels, key names, counts); none speaks in the team's voice. Each has an entry in
// tools/ui_strings.py (ids prefixed "game_"). Place names and sub lines always come from data/town.json.
export const STR = Object.freeze({
  keyRead: (label) => `E · Read ${label}`,
  keyCallTrain: "E · Call the train",
  keyBoard: "E · Board",
  keyOpen: "E · Open page",
  coming: "Opens when it is posted",
  comingToast: (label) => `${label} · Opens when it is posted`,
  close: "Close",
  openAsPage: "Open as a page",
  esc: "Esc",
  locHint: "Press F or click Locations to jump anywhere",
});
