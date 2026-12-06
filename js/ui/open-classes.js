// js/ui/open-classes.js: one place that recomputes the body classes for the open cards (card-open, talk-open, help-open).
// Was pasted in card.js, help.js and panel.js; behaviour is identical to those copies. No-op without a body/classList/querySelector.
export function syncOpenClasses(doc) {
  if (!(doc && doc.body && doc.body.classList && doc.querySelector)) return;
  const q = (s) => !!doc.querySelector(s);
  doc.body.classList.toggle("card-open", q("#lm-card:not([hidden]), #dialogue:not([hidden]), #help-card:not([hidden])"));
  doc.body.classList.toggle("talk-open", q("#dialogue:not([hidden])"));
  doc.body.classList.toggle("help-open", q("#help-card:not([hidden])"));
}
