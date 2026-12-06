// Polish round: header wordmark contrast, build-page column, phone table/dock rules. Static checks on the shipped CSS.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (fg, bg, a) => fg.map((v, i) => v * a + bg[i] * (1 - a));

test("wordmark: >= 4.5:1 on its plate over the brightest and darkest scene behind it (diorama sky, map, night street)", () => {
  const css = read("index.html");
  const rule = css.match(/#landing h1 \{([^}]*)\}/)[1];
  const color = hex(rule.match(/color:\s*(#[0-9a-f]{6})/i)[1]);
  const m = rule.match(/background:\s*rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);
  assert.ok(m, "the wordmark has its own translucent plate");
  const plate = [+m[1], +m[2], +m[3]], alpha = +m[4];
  for (const [name, back] of [["white", [255, 255, 255]], ["sunset orange", [232, 168, 96]], ["sand", [239, 227, 200]], ["night", [11, 16, 32]], ["map brown", [43, 29, 38]]]) {
    const r = ratio(color, mix(plate, back, alpha));
    assert.ok(r >= 4.5, `${name}: ${r.toFixed(2)}:1`);
  }
  assert.ok(!/data-view="diorama"\] #landing h1/.test(css), "no per-view dark-red override left");
});

test("build pages: one centred reading column, header block lines up with the cards", () => {
  const css = read("archive/archive.css");
  assert.match(css, /body\[data-place\^="build-"\] \.bp-list \{[^}]*margin-inline: auto/);
  const col = css.match(/body\[data-place\^="build-"\] \.page-head > \.wrap[^{]*\{[^}]*max-width:\s*([\d.]+)rem/);
  assert.ok(col, "header block and card block share a max width");
  const rem = +col[1];
  assert.ok(rem >= 40 && rem <= 50, `column ${rem}rem`);
  // line length: card padding 1.4rem a side + wrap padding 1rem a side; Spectral averages about 0.46em per character at 1.06rem
  const textRem = rem - 2 - 2.8;
  const chars = (textRem * 1.06 ** -1) / 0.46;
  assert.ok(chars >= 65 && chars <= 90, `about ${Math.round(chars)} characters a line`);
});

test("phone: tables stack into cards under 700px, and the archive sound button is compact with room beneath", () => {
  const css = read("archive/archive.css");
  assert.match(css, /@media \(max-width: 43\.75rem\) \{[^@]*\.table-wrap tr \{[^}]*display|\.table-wrap tr, \.table-wrap td/);
  assert.match(css, /\.table-wrap table, \.table-wrap tbody, \.table-wrap tr, \.table-wrap td, \.table-wrap th \{ display: block/);
  const js = read("archive/archive.js");
  assert.match(js, /@media \(max-width:40rem\)\{\.sound-dock\{[^}]*\}\.sound-dock button\{width:2\.5rem/);
  assert.match(js, /\.site-foot\{padding-bottom:4rem\}/);
});
