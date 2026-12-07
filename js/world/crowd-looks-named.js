// js/world/crowd-looks-named.js (P3-07): the four first-wave show characters in the same flat low-poly vocabulary as the townsfolk
// (crowd-looks-folk.js): boxes, 6-sided cylinders and low spheres, figure-local space (feet at y 0, front +z), the same part ids and
// PIVOTS so the crowd shader poses them. At most 450 triangles each. Each look has one loud silhouette cue so it reads at night:
//   dolores: pale blue dress, white apron, long light hair      mib: tall, black hat and long black coat, silver hatband
//   maeve:   crimson dress with a bustle, dark hair up in a bun  teddy: tan hat, brown vest, dark brown duster
// NAMED_KEY lists each look's loud colours; tests hold them 60 RGB units from the six host coats.
import { partGeometry, faceSpec, shade } from "./crowd-looks-folk.js";

export const NAMED_COLORS = Object.freeze({
  dolores: { dress: 0x78a8f0, apron: 0xf0ece0, hair: 0xe8dcb0, skin: 0xe0bd9c },
  maeve: { dress: 0xe02040, trim: 0xf0e0c8, hair: 0x2a1c1c, skin: 0xcfa586 },
  mib: { coat: 0x16161c, hat: 0x16161c, band: 0x9a9aa4, shirt: 0xd8d0b8, skin: 0xcfa586 },
  teddy: { duster: 0x4a3020, vest: 0x5a3a24, hat: 0xc8b088, skin: 0xcfa586 },
  clementine: { dress: 0xd87888, shawl: 0xf0e4d8, hair: 0x8a4a28, skin: 0xe0bd9c },
  hector: { coat: 0x1c1c22, hat: 0x1c1c22, band: 0xd8ccb0, shirt: 0xd8d0b8, skin: 0xb88a68 },
  armistice: { coat: 0x24242a, hair: 0xece4d4, stripe: 0x5c0818, skin: 0xcfa586 },
  lawrence: { coat: 0x8c8c3c, cap: 0x4a6038, cigar: 0xf0e8d0, skin: 0xcfa586 },
  william: { coat: 0xe8e0cc, hat: 0xf4f0e4, pants: 0x6a6a72, skin: 0xe0bd9c },
  logan: { vest: 0x1c1c24, cravat: 0xe81830, hat: 0x2a2630, shirt: 0xc8c0b0, flask: 0xc0c4cc, skin: 0xcfa586 },
});
export const NAMED_KEY = Object.freeze({
  dolores: [0x78a8f0], maeve: [0xe02040], mib: [0x16161c], teddy: [0x4a3020, 0x5a3a24, 0xc8b088],
  clementine: [0xd87888], hector: [0x1c1c22], armistice: [0xece4d4, 0x5c0818], lawrence: [0x8c8c3c], william: [0xe8e0cc], logan: [0xe81830],
});
export const NAMED_IDS = Object.freeze(Object.keys(NAMED_COLORS));
const BOOT = 0x2a1c16;

const box = (w, h, d, x, y, z, c, part = 0) => ({ s: "box", d: [w, h, d], p: [x, y, z], c, part });
const cyl = (rt, rb, h, x, y, z, c, part = 0, seg = 6) => ({ s: "cyl", d: [rt, rb, h, seg], p: [x, y, z], c, part });
const sph = (r, x, y, z, c, part = 1) => ({ s: "sph", d: [r, 6, 4], p: [x, y, z], c, part });
const boots = (c = BOOT) => [-1, 1].map((s) => box(0.22, 0.14, 0.3, s * 0.1, 0.07, 0.06, c, s < 0 ? 2 : 3));
const legs = (pants) => [-1, 1].flatMap((s) => [box(0.2, 0.8, 0.24, s * 0.13, 0.5, 0, pants, s < 0 ? 2 : 3), box(0.22, 0.14, 0.34, s * 0.13, 0.07, 0.05, BOOT, s < 0 ? 2 : 3)]);
const arms = (sleeve, skin, y = 1.1, len = 0.6) => [-1, 1].flatMap((s) => [box(0.13, len, 0.15, s * 0.32, y, 0, sleeve, s < 0 ? 4 : 5), box(0.11, 0.11, 0.11, s * 0.32, y - len / 2 - 0.04, 0, skin, s < 0 ? 4 : 5)]);
const head = (skin, y = 1.64, face = {}) => [sph(0.16, 0, y, 0, skin), ...faceSpec({ skin, y, ...face })];

const BUILD = {
  dolores: (c) => [
    ...boots(), cyl(0.2, 0.42, 0.85, 0, 0.55, 0, c.dress), box(0.46, 0.4, 0.28, 0, 1.2, 0, c.dress), box(0.3, 0.55, 0.03, 0, 0.62, 0.3, c.apron), box(0.3, 0.22, 0.03, 0, 1.2, 0.15, c.apron),
    ...arms(c.dress, c.skin), ...head(c.skin, 1.64, { iris: 0x3a6ea8, brow: 0x7a5a38 }), sph(0.185, 0, 1.68, -0.03, c.hair), box(0.34, 0.55, 0.08, 0, 1.4, -0.17, c.hair, 1),
  ],
  maeve: (c) => [
    ...boots(), cyl(0.2, 0.4, 0.85, 0, 0.55, 0, c.dress), box(0.44, 0.38, 0.28, 0, 1.2, 0, c.dress), box(0.46, 0.08, 0.3, 0, 1.0, 0, c.trim), box(0.46, 0.22, 0.3, 0, 0.88, -0.26, c.dress),
    ...arms(c.dress, c.skin), ...head(c.skin, 1.64, { iris: 0x0c0806, brow: 0x1c1212 }), sph(0.18, 0, 1.69, -0.02, c.hair), sph(0.1, 0, 1.88, -0.06, c.hair),
  ],
  mib: (c) => [
    ...boots(), ...legs(0x1a1a20), cyl(0.27, 0.4, 1.1, 0, 0.72, 0, c.coat), box(0.56, 0.5, 0.32, 0, 1.3, 0, c.coat), box(0.14, 0.34, 0.02, 0, 1.32, 0.17, c.shirt),
    ...arms(c.coat, c.skin, 1.15, 0.62), ...head(c.skin, 1.74, { hard: true, brow: 0x2a2420, stubble: 0x8a6a56 }), cyl(0.4, 0.4, 0.03, 0, 1.9, 0, c.hat, 1), cyl(0.15, 0.19, 0.26, 0, 2.03, 0, c.hat, 1), cyl(0.2, 0.2, 0.04, 0, 1.94, 0, c.band, 1),
  ],
  teddy: (c) => [
    ...legs(0x4a3c30), cyl(0.24, 0.4, 0.95, 0, 0.8, 0, c.duster), box(0.52, 0.5, 0.3, 0, 1.2, 0, c.duster), box(0.32, 0.5, 0.03, 0, 1.2, 0.17, c.vest),
    ...arms(c.duster, c.skin), ...head(c.skin, 1.64, { brow: 0x4a3420, stubble: 0x9a7a62 }), cyl(0.36, 0.36, 0.03, 0, 1.8, 0, c.hat, 1), cyl(0.15, 0.19, 0.22, 0, 1.91, 0, c.hat, 1),
  ],
  clementine: (c) => [
    ...boots(), cyl(0.2, 0.4, 0.85, 0, 0.55, 0, c.dress), box(0.44, 0.4, 0.28, 0, 1.2, 0, c.dress), box(0.6, 0.16, 0.34, 0, 1.36, 0, c.shawl), box(0.3, 0.4, 0.04, 0, 1.12, 0.17, c.shawl),
    ...arms(c.dress, c.skin), ...head(c.skin), sph(0.185, 0, 1.68, -0.03, c.hair), box(0.3, 0.45, 0.08, 0, 1.45, -0.17, c.hair, 1),
  ],
  hector: (c) => [
    ...boots(), ...legs(0x1a1a20), cyl(0.26, 0.4, 1.0, 0, 0.75, 0, c.coat), box(0.54, 0.5, 0.32, 0, 1.3, 0, c.coat), box(0.1, 0.62, 0.02, 0, 1.3, 0.17, c.band),
    ...arms(c.coat, c.skin, 1.15, 0.62), ...head(c.skin, 1.74), cyl(0.42, 0.42, 0.03, 0, 1.9, 0, c.hat, 1), cyl(0.16, 0.2, 0.24, 0, 2.02, 0, c.hat, 1),
  ],
  armistice: (c) => [
    ...boots(), ...legs(0x1a1a20), cyl(0.25, 0.36, 0.9, 0, 0.78, 0, c.coat), box(0.5, 0.5, 0.3, 0, 1.25, 0, c.coat), box(0.14, 0.62, 0.17, 0.32, 1.1, 0, c.stripe, 5),
    box(0.1, 0.1, 0.2, 0.32, 1.55, 0, c.stripe, 5), box(0.11, 0.11, 0.11, 0.32, 0.76, 0, c.skin, 5),
    box(0.13, 0.6, 0.15, -0.32, 1.1, 0, c.coat, 4), box(0.11, 0.11, 0.11, -0.32, 0.76, 0, c.skin, 4), ...head(c.skin), sph(0.185, 0, 1.68, -0.03, c.hair), box(0.3, 0.3, 0.08, 0, 1.5, -0.17, c.hair, 1),
  ],
  lawrence: (c) => [
    ...boots(), ...legs(0x4a4034), cyl(0.24, 0.38, 0.9, 0, 0.78, 0, c.coat), box(0.52, 0.5, 0.3, 0, 1.2, 0, c.coat),
    ...arms(c.coat, c.skin), ...head(c.skin), cyl(0.2, 0.2, 0.05, 0, 1.78, 0, c.cap, 1), sph(0.18, 0, 1.76, 0, c.cap, 1), box(0.16, 0.03, 0.12, 0, 1.72, 0.2, c.cap, 1), box(0.14, 0.04, 0.04, 0.1, 1.58, 0.18, c.cigar, 1),
  ],
  william: (c) => [
    ...boots(), ...legs(c.pants), cyl(0.24, 0.38, 0.85, 0, 0.8, 0, c.coat), box(0.52, 0.5, 0.3, 0, 1.2, 0, c.coat),
    ...arms(c.coat, c.skin), ...head(c.skin), cyl(0.34, 0.34, 0.03, 0, 1.8, 0, c.hat, 1), cyl(0.16, 0.2, 0.24, 0, 1.92, 0, c.hat, 1),
  ],
  logan: (c) => [
    ...boots(), ...legs(0x2a2630), cyl(0.22, 0.34, 0.8, 0, 0.82, 0, c.vest), box(0.5, 0.5, 0.3, 0, 1.2, 0, c.shirt), box(0.5, 0.46, 0.32, 0, 1.2, 0.01, c.vest), box(0.16, 0.12, 0.05, 0, 1.4, 0.18, c.cravat), box(0.1, 0.14, 0.04, 0, 1.3, 0.19, c.cravat),
    box(0.1, 0.14, 0.06, 0.28, 0.9, 0.1, c.flask, 3), ...arms(c.shirt, c.skin), ...head(c.skin), cyl(0.32, 0.32, 0.03, 0, 1.8, 0, c.hat, 1), cyl(0.15, 0.19, 0.2, 0, 1.9, 0, c.hat, 1),
  ],
};

// ---- cast27 placeholder looks: plain figures in distinct colours until each character gets a real look (no hat, no loud cue) ----
// kind: "suit" (jacket and trousers one colour), "coat" (white long coat), "plain" (shirt and trousers), "dress" (skirt).
export const PLACEHOLDER_COLORS = Object.freeze({
  angela: { kind: "dress", top: 0x7a3a5a, pants: 0x7a3a5a, hair: 0x2a1c1c, skin: 0xd8b090 },
  rebus: { kind: "plain", top: 0x6a4a2a, pants: 0x3a3028, hair: 0x4a3020, skin: 0xcfa586 },
  pickett: { kind: "plain", top: 0xa8905a, pants: 0x4a4034, hair: 0x6a5a48, skin: 0xcfa586 },
  ford: { kind: "suit", top: 0x1a1a20, pants: 0x1a1a20, hair: 0xb8b0a8, skin: 0xd8b090, beard: 0xe6e2dc },
  bernard: { kind: "plain", top: 0x4a5870, pants: 0x20283c, hair: 0x2a2a2a, skin: 0xa07858, glasses: 0x16161a },
  arnold: { kind: "suit", top: 0x2c2c38, pants: 0x2c2c38, hair: 0x3a3028, skin: 0xcfa586 },
  elsie: { kind: "coat", top: 0xeeeeee, pants: 0x3a3a44, hair: 0x6a3a28, skin: 0xe0bd9c },
  theresa: { kind: "suit", top: 0x6c7078, pants: 0x6c7078, hair: 0x1c1816, skin: 0xd8b090 },
  hale: { kind: "suit", top: 0x9a2a2a, pants: 0x3a1c1c, hair: 0x7a6a4a, skin: 0xe0bd9c },
  stubbs: { kind: "plain", top: 0x28324a, pants: 0x1c2234, hair: 0x1c1816, skin: 0x8a6448 },
  felix: { kind: "coat", top: 0xf4f4f4, pants: 0x585c64, hair: 0x2a2018, skin: 0xcfa586 },
  sylvester: { kind: "coat", top: 0xe6e8ea, pants: 0x20283c, hair: 0xc0a060, skin: 0xe0bd9c },
  akecheta: { kind: "plain", top: 0x7a4a2a, pants: 0x5a3a24, hair: 0x14100e, skin: 0xa07858 },
  emily: { kind: "dress", top: 0x8a7aa8, pants: 0x8a7aa8, hair: 0xa07a3a, skin: 0xe0bd9c },
  juliet: { kind: "dress", top: 0x3a6a5a, pants: 0x3a6a5a, hair: 0x3a2418, skin: 0xd8b090 },
  jamesdelos: { kind: "suit", top: 0x3e3e48, pants: 0x3e3e48, hair: 0xd0ccc4, skin: 0xe0bd9c },
  wyatt: { kind: "plain", top: 0x4a5a6a, pants: 0x3a3a3a, hair: 0x5a4a30, skin: 0xcfa586 },
  // show-people scene figures (non-talkable, standing at a landmark): each has a hat, apron or coat cue
  peterabernathy: { kind: "coat", top: 0x7a5a3a, pants: 0x4a4034, hair: 0xb8b4ac, skin: 0xd8b090, hat: { c: 0xc8b070, r: 0.34, h: 0.18 }, stache: 0xb8b4ac },
  lawrencesdaughter: { kind: "dress", top: 0xc8a878, pants: 0xc8a878, hair: 0x2a1c1c, skin: 0xcfa586, shawl: 0x9a4a38 },
  majorcraddock: { kind: "long", top: 0x6c7078, pants: 0x4a4a52, hair: 0x3a3028, skin: 0xcfa586, hat: { c: 0x8c9096, r: 0.36, h: 0.2 }, band: 0xd8c070, stache: 0x3a3028 },
  ellazo: { kind: "long", top: 0x3a2a22, pants: 0x2a2018, hair: 0x14100e, skin: 0xa07858, hat: { c: 0x2a1c16, r: 0.42, h: 0.2 }, band: 0x9a2a2a, bandana: 0x9a2a2a },
  slimmiller: { kind: "plain", top: 0x8a7a5a, pants: 0x4a3c30, hair: 0x6a5a48, skin: 0xcfa586, hat: { c: 0xa09070, r: 0.34, h: 0.2 }, vest: 0x4a3a2a },
});
// Sweetwater townsfolk who are show characters (folk id -> look in FOLK_SHOW_LOOK, crowd-looks-folk.js). Same builder as the placeholders.
export const SHOW_COLORS = Object.freeze({
  kissy: { kind: "plain", top: 0xe8e4d8, pants: 0x2a2a30, hair: 0x14100e, skin: 0xa87a58, vest: 0x2a5a3a },
  mariposabartender: { kind: "plain", top: 0xe8e4d8, pants: 0x2c2c34, hair: 0x14100e, skin: 0xcfa586, apron: 0xf4f0e4, sleeves: 0xe8e4d8 },
  walter: { kind: "long", top: 0x8a7a62, pants: 0x4a4034, hair: 0x6a5a48, skin: 0xcfa586, hat: { c: 0x6a5a44, r: 0.34, h: 0.2 } },
  sheriffreed: { kind: "suit", top: 0x4a3a2c, pants: 0x2c2c34, hair: 0x8a8478, skin: 0xcfa586, hat: { c: 0x3a2a1e, r: 0.4, h: 0.24 }, badge: 0xd8d8e0 },
  deputyfoss: { kind: "plain", top: 0xd8d0b8, pants: 0x4a3c30, hair: 0x14100e, skin: 0x8a6448, vest: 0x5a3a24, badge: 0xd8d8e0 },
  deputyroe: { kind: "plain", top: 0x5a6a7a, pants: 0x3a3a44, hair: 0x6a4a2a, skin: 0xe0bd9c, hat: { c: 0x6a5a40, r: 0.34, h: 0.18 }, badge: 0xd8d8e0 },
  horacecalhoun: { kind: "long", top: 0x4a4038, pants: 0x3a3028, hair: 0x3a2a20, skin: 0xcfa586, bandana: 0xa83a2a, ragged: true },
  holden: { kind: "long", top: 0x3a3a3c, pants: 0x2c2c34, hair: 0x5a4a30, skin: 0xcfa586, hat: { c: 0x2a2622, r: 0.38, h: 0.22 } },
  samuelwalrus: { kind: "plain", top: 0x8a6a48, pants: 0x4a4034, hair: 0x6a5a48, skin: 0xe0bd9c, hat: { c: 0x7a6a50, r: 0.36, h: 0.18 }, stache: 0x4a3a28, bigStache: true },
  tenderloin: { kind: "long", top: 0x6a5a40, pants: 0x3a3028, hair: 0x14100e, skin: 0xa07858, hat: { c: 0x3a2e24, r: 0.4, h: 0.22 }, band: 0xc8b890 },
  marti: { kind: "suit", top: 0xece0c4, pants: 0xece0c4, hair: 0x7a5a30, skin: 0xe0bd9c, hat: { c: 0xf4f0e4, r: 0.36, h: 0.2 } },
  craig: { kind: "suit", top: 0xb8c0cc, pants: 0x6a727c, hair: 0x3a2a20, skin: 0xe0bd9c, hat: { c: 0x8a9098, r: 0.34, h: 0.18 } },
  maurice: { kind: "plain", top: 0xa83a3a, pants: 0x3a3a44, hair: 0x3a2a20, skin: 0xcfa586, plaid: 0x2a2a2e },
  cookie: { kind: "plain", top: 0xd8d0b8, pants: 0x4a4034, hair: 0x8a8478, skin: 0xcfa586, apron: 0xe8e0cc, hat: { c: 0xf0ece0, r: 0.2, h: 0.1 } },
});
export const SHOW_IDS = Object.freeze(Object.keys(SHOW_COLORS));
export const PLACEHOLDER_IDS = Object.freeze(Object.keys(PLACEHOLDER_COLORS));
const placeholder = (c) => {
  const long = c.kind === "long";
  const body = c.kind === "dress"
    ? [...boots(), cyl(0.2, 0.38, 0.8, 0, 0.55, 0, c.top), box(0.44, 0.4, 0.28, 0, 1.2, 0, c.top), ...(c.shawl ? [box(0.58, 0.14, 0.32, 0, 1.36, 0, c.shawl)] : [])]
    : c.kind === "coat"
      ? [...legs(c.pants), cyl(0.24, 0.36, 0.9, 0, 0.78, 0, c.top), box(0.5, 0.5, 0.3, 0, 1.2, 0, c.top), box(0.12, 0.3, 0.02, 0, 1.3, 0.17, 0x6a7a9a)]
      : long
        ? [...boots(), ...legs(c.pants), cyl(0.26, 0.38, 1.0, 0, 0.75, 0, c.top), box(0.54, 0.5, 0.32, 0, 1.3, 0, c.top), box(0.12, 0.5, 0.02, 0, 1.3, 0.17, 0xd8d0b8)]
        : [...legs(c.pants), box(0.5, 0.55, 0.3, 0, 1.2, 0, c.top), ...(c.kind === "suit" ? [box(0.08, 0.32, 0.02, 0, 1.28, 0.17, 0xd8d8e0)] : [])];
  const x = [];
  if (c.vest) x.push(box(0.52, 0.46, 0.32, 0, 1.2, 0.01, c.vest));
  if (c.plaid) x.push(box(0.52, 0.06, 0.31, 0, 1.3, 0.01, c.plaid), box(0.52, 0.06, 0.31, 0, 1.1, 0.01, c.plaid));
  if (c.apron) x.push(box(0.44, 0.62, 0.03, 0, 0.95, 0.18, c.apron));
  if (c.badge) x.push(box(0.09, 0.09, 0.03, 0.14, 1.34, 0.19, c.badge));
  if (c.ragged) x.push(box(0.1, 0.3, 0.02, 0.2, 0.7, 0.2, 0x2a2420), box(0.1, 0.24, 0.02, -0.2, 0.74, 0.2, 0x2a2420));
  const sleeve = c.sleeves || (c.kind === "dress" ? c.skin : c.top);
  const face = [];
  if (c.bandana) face.push(box(0.24, 0.1, 0.22, 0, 1.55, 0.04, c.bandana, 1));
  if (c.stache) face.push(box(c.bigStache ? 0.3 : 0.18, c.bigStache ? 0.07 : 0.04, 0.05, 0, 1.6, 0.17, c.stache, 1));
  const hat = c.hat ? [cyl(c.hat.r, c.hat.r, 0.03, 0, 1.8, 0, c.hat.c, 1), cyl(0.14, 0.17, c.hat.h, 0, 1.8 + c.hat.h / 2, 0, c.hat.c, 1), ...(c.band ? [cyl(0.175, 0.175, 0.04, 0, 1.84, 0, c.band, 1)] : [])] : [];
  return [...body, ...x, ...arms(sleeve, c.skin), ...head(c.skin, 1.64, { brow: shade(c.hair, 0.7), beard: c.beard, glasses: c.glasses, stubble: c.stubble }), sph(0.18, 0, 1.69, -0.03, c.hair), ...face, ...hat];
};

/** True for a look this module builds (the ten named looks and the placeholders). */
export const isNamedLook = (id) => !!BUILD[id] || !!PLACEHOLDER_COLORS[id] || !!SHOW_COLORS[id];

/** Part specs of a named look id. Fresh array each call. */
export function namedSpec(id) {
  if (PLACEHOLDER_COLORS[id]) return placeholder(PLACEHOLDER_COLORS[id]);
  if (SHOW_COLORS[id]) return placeholder(SHOW_COLORS[id]);
  if (!BUILD[id]) throw new RangeError(`named look "${id}" unknown`);
  return BUILD[id](NAMED_COLORS[id]);
}
export const namedParts = (id) => namedSpec(id).map(partGeometry);
export const namedTris = (id) => namedParts(id).reduce((n, p) => n + p.geo.getAttribute("position").count / 3, 0);
