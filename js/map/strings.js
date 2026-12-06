// js/map/strings.js (WP11): every visitor-facing word on the M map. Short factual labels derived from town.json;
// no team-attributed prose. Builds 1, 3, 4, 5, 7 are individual, 2, 6, 8 team (master conv. 1 / 3.3).
export const INDIVIDUAL = Object.freeze([1, 3, 4, 5, 7]);

export const STR = Object.freeze({
  heading: "Places",
  back: "Back to the town",
  walk: "Walk there",
  read: "Read it",
  member: "Open member page",
  notPosted: "Not posted yet",
  visited: "Visited",
  here: "You are here",
  close: "Close",
  hide: "Hide list",
  show: "Show list",
  hint: "Click a place, or press M or Esc to go back",
});

const title = (s) => String(s || "").toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

/** One-line name used on the panel button and the card heading. */
export function placeName(p) {
  if (p.build) return `Build ${p.build} · ${p.sub || ""}`.replace(/ · $/, "");
  if (p.kind === "host") return String(p.label || p.id);
  return title(p.label || p.id);
}

/** Second line of the card: Individual / Team for Builds, the host's path, otherwise the place's own sub line. */
export function placeDetail(p) {
  if (p.build) return INDIVIDUAL.includes(p.build) ? "Individual" : "Team";
  return p.sub ? String(p.sub) : "";
}

/** Single character drawn on the marker: the Build number, a host's initial, otherwise the first letter. */
export function markerChar(p) {
  if (p.build) return String(p.build);
  const words = String(p.label || p.id).replace(/^the\s+/i, "").trim();
  return (words[0] || "?").toUpperCase();
}

/** Can the card offer Read it? Coming places and places without a page cannot. */
export const canRead = (p) => p.status !== "coming" && !!p.href;

/** Panel order: Builds 1..8, the other buildings, hosts, then landmarks (the gate). Stable within a group. */
export function orderPlaces(places) {
  const rank = (p) => (p.build ? 0 : p.kind === "building" ? 1 : p.kind === "host" ? 2 : 3);
  return places
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || (a.p.build || 0) - (b.p.build || 0) || a.i - b.i)
    .map((x) => x.p);
}
