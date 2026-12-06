// js/map/markers.js (WP11): one constant-size sprite per place (sizeAttenuation off, about 30 px).
// Open and not yet read = paper fill + oxblood ring; read = gold fill + check; coming = dashed grey ring.
// The selected place gets a thicker ring. No three.js picking here: clicks go through the footprint proxies.
import * as THREE from "three";
import { markerChar } from "./strings.js";

export const MARKER_PX = 30;
export const MARKER_LIFT = 3; // m above the roof
export const INK = Object.freeze({ paper: "#f5ead2", oxblood: "#7a1f1a", gold: "#e2b44b", grey: "#8f8a80", ink: "#2b1a12" });

/** "visited" | "coming" | "open" for a place given the visited id set. */
export function markerKind(place, visited) {
  if (place.status === "coming") return "coming";
  return visited.has(place.id) ? "visited" : "open";
}

function draw(g, N, ch, kind, selected) {
  g.clearRect(0, 0, N, N);
  const c = N / 2, r = N * 0.4;
  g.setLineDash([]);
  g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2);
  g.fillStyle = kind === "visited" ? INK.gold : kind === "coming" ? "rgba(228,222,210,.85)" : INK.paper;
  g.fill();
  g.lineWidth = N * (selected ? 0.11 : 0.07);
  g.strokeStyle = kind === "coming" ? INK.grey : INK.oxblood;
  if (kind === "coming") g.setLineDash([N * 0.09, N * 0.06]);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = kind === "coming" ? INK.grey : INK.ink;
  g.font = `700 ${Math.round(N * 0.42)}px Georgia, "Times New Roman", serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(ch, c, c + N * 0.02);
  if (kind === "visited") { // small check badge, lower right
    const bx = c + r * 0.72, by = c + r * 0.72, br = N * 0.16;
    g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.fillStyle = INK.oxblood; g.fill();
    g.beginPath(); g.moveTo(bx - br * 0.5, by); g.lineTo(bx - br * 0.1, by + br * 0.45); g.lineTo(bx + br * 0.55, by - br * 0.45);
    g.lineWidth = N * 0.045; g.strokeStyle = INK.paper; g.stroke();
  }
}

export function createMarkers(places, doc = globalThis.document) {
  const group = new THREE.Group();
  group.name = "map:markers";
  group.visible = false;
  const items = new Map(); // id -> {sprite, canvas, g, tex, place, key}
  const N = 64;
  for (const p of places) {
    let canvas = null, g = null;
    if (doc && typeof doc.createElement === "function") {
      canvas = doc.createElement("canvas");
      canvas.width = canvas.height = N;
      g = canvas.getContext ? canvas.getContext("2d") : null;
    }
    const tex = canvas && g ? new THREE.CanvasTexture(canvas) : null;
    if (tex) tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true, fog: false });
    const sprite = new THREE.Sprite(mat);
    sprite.name = "marker:" + p.id;
    sprite.userData.placeId = p.id;
    sprite.position.set(p.x, (p.h || 3) + MARKER_LIFT, p.z);
    sprite.renderOrder = 15;
    group.add(sprite);
    items.set(p.id, { sprite, g, tex, place: p, key: "" });
  }
  const api = {
    group,
    items,
    /** Repaint the markers whose state changed. */
    paint(visited, selectedId) {
      for (const [id, it] of items) {
        const kind = markerKind(it.place, visited);
        const key = kind + (id === selectedId ? ":sel" : "");
        if (key === it.key) continue;
        it.key = key;
        it.sprite.userData.kind = kind;
        if (it.g) { draw(it.g, N, markerChar(it.place), kind, id === selectedId); it.tex.needsUpdate = true; }
      }
    },
    /** Constant pixel size: scale = px / viewport height * 2 tan(fov / 2) (sizeAttenuation off). */
    resize(viewportH, fov) {
      const s = (MARKER_PX / Math.max(1, viewportH)) * 2 * Math.tan(((fov || 32) * Math.PI) / 360);
      for (const it of items.values()) it.sprite.scale.set(s, s, 1);
    },
    kind: (id) => (items.get(id) ? items.get(id).sprite.userData.kind : null),
    dispose() {
      for (const it of items.values()) { if (it.tex) it.tex.dispose(); it.sprite.material.dispose(); }
      group.clear();
    },
  };
  return api;
}
