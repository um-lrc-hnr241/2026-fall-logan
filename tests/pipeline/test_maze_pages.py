"""WP5a: Maze-look Build pages (p2-05 section 4, review items 17, 24, 28, 29). Plain unittest, no browser.

Run with: python3 -P -m unittest discover -s tests/pipeline -p 'test_maze_pages.py'
Fail-before on main 556a1fe: test_build_order_posted_first, test_band_classes, test_fonts_self_hosted,
test_build_pages_have_chips (build-3 started with the missing member, no bands, no fonts).
"""

import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(ROOT / "tools"))
from helpers import Page  # noqa: E402

ARCHIVE = ROOT / "archive"
CONTENT = ROOT / "content"
BUILDS = sorted((ARCHIVE / "builds").glob("build-*.html"))


def members():
    return json.loads((CONTENT / "members.json").read_text(encoding="utf-8"))


def paper_ids(text):
    """ids of every <article class="paper..."> in document order, with whether it is a missing slot."""
    return [(m.group(2), "missing" in m.group(1).split()) for m in
            re.finditer(r'<article class="(paper[^"]*)" id="([^"]+)"', text)]


class BuildOrder(unittest.TestCase):
    def test_build_order_posted_first(self):
        """Posted papers in members.json order, then the missing members in members.json order."""
        stems = [m["stem"] for m in members()]
        self.assertGreaterEqual(len(BUILDS), 5)
        for f in BUILDS:
            ids = paper_ids(f.read_text(encoding="utf-8"))
            posted = [i for i, miss in ids if not miss]
            missing = [i for i, miss in ids if miss]
            self.assertEqual([i for i, _ in ids], posted + missing, f"{f.name}: a missing member sits before a posted paper")
            self.assertEqual(posted, [s for s in stems if s in posted], f"{f.name}: posted papers out of members.json order")
            self.assertEqual(missing, [s for s in stems if s in missing], f"{f.name}: missing members out of members.json order")
            if ids:
                self.assertEqual(sorted(posted + missing), sorted(stems), f"{f.name}: every member has a card")
        b3 = paper_ids((ARCHIVE / "builds" / "build-3.html").read_text(encoding="utf-8"))
        self.assertEqual(b3[0], ("ian", False), "build-3 opens with a posted paper, not aaron")

    def test_build_pages_have_chips(self):
        for f in BUILDS:
            t = f.read_text(encoding="utf-8")
            ids = paper_ids(t)
            m = re.search(r'<nav class="contents".*?</nav>', t, re.S)
            self.assertTrue(m, f.name)
            chips = re.findall(r"<li( class=\"missing\")?>", m.group(0))
            self.assertEqual(len(chips), len(members()), f"{f.name}: one chip per member")
            flags = [bool(c) for c in chips]
            self.assertEqual(flags, sorted(flags), f"{f.name}: dashed (missing) chips come last")
            if ids:
                self.assertEqual(len([c for c in flags if not c]), len([i for i, miss in ids if not miss]))
            self.assertEqual(len(re.findall(r'class="team-text chip-host"', m.group(0))), len(members()), f"{f.name}: host-name chips")

    def test_papers_are_open_and_linked(self):
        t = (ARCHIVE / "builds" / "build-3.html").read_text(encoding="utf-8")
        self.assertNotIn("<details", t)
        self.assertIn('href="../members/ian.html#build-3"', t)
        self.assertIn('class="pd-who"', t)


def luminance(hexcol):
    h = hexcol.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def ratio(a, b):
    hi, lo = sorted([luminance(a), luminance(b)], reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def mix(a, b):
    a, b = a.lstrip("#"), b.lstrip("#")
    return "#" + "".join("%02x" % ((int(a[i:i + 2], 16) + int(b[i:i + 2], 16)) // 2) for i in (0, 2, 4))


class Bands(unittest.TestCase):
    css = (ARCHIVE / "archive.css").read_text(encoding="utf-8")

    def var(self, name):
        return re.search(r"--" + name + r":\s*(#[0-9a-fA-F]{6})", self.css).group(1)

    def band(self, n):
        m = re.search(r"\.band-%d\s*\{[^}]*--b0:\s*var\(--(r\d)\);\s*--b1:\s*var\(--(r\d)\)" % n, self.css)
        self.assertTrue(m, f".band-{n} gradient missing in archive.css")
        return self.var(m.group(1)), self.var(m.group(2))

    def test_band_classes(self):
        for f in BUILDS:
            n = int(re.search(r"build-(\d+)", f.name).group(1))
            t = f.read_text(encoding="utf-8")
            head = re.search(r'<main[^>]*>\s*<section class="([^"]*)"', t)
            self.assertTrue(head, f.name)
            cls = head.group(1).split()
            self.assertIn("page-head", cls)
            self.assertIn(f"band-{n}", cls, f.name)
            self.assertEqual("dark" in cls, n >= 4, f"{f.name}: .dark from Build 4 on")
            eyebrow = re.search(r'<p class="eyebrow">(.*?)</p>', t).group(1)
            due = next(b["due"] for b in json.loads((CONTENT / "site.json").read_text(encoding="utf-8"))["builds"] if b["n"] == n)
            self.assertIn(f"Due {due}", eyebrow)
            self.assertIn(f"Build {n}", eyebrow)

    def test_band_contrast(self):
        """Eyebrow (small text, 4.5:1) against the top of the band, h1 (large, 3:1) against its middle."""
        ox, ink, bone = self.var("ox"), self.var("ink"), self.var("bone")
        eyebrow_dark = re.search(r"\.dark \.eyebrow \{ color: (#[0-9a-f]{6})", self.css).group(1)
        for n in (1, 3, 4, 5, 7):
            b0, b1 = self.band(n)
            mid = mix(b0, b1)
            if n >= 4:
                self.assertGreaterEqual(ratio(eyebrow_dark, b0), 4.5, f"band-{n} eyebrow")
                self.assertGreaterEqual(ratio(bone, b0), 4.5, f"band-{n} lede")
                self.assertGreaterEqual(ratio(bone, mid), 3.0, f"band-{n} h1")
            else:
                self.assertGreaterEqual(ratio(ox, b0), 4.5, f"band-{n} eyebrow")
                self.assertGreaterEqual(ratio(ox, mid), 3.0, f"band-{n} h1")
                self.assertGreaterEqual(ratio(ink, b1), 4.5, f"band-{n} lede")


    def decls(self, selector):
        """Declarations of every top-level rule whose selector list names `selector` exactly (later rules win)."""
        out = {}
        for sels, body in re.findall(r"(?m)^([^@{}\n][^{}]*)\{([^{}]*)\}", self.css):
            if selector in [x.strip() for x in sels.split(",")]:
                for d in body.split(";"):
                    if ":" in d:
                        k, v = d.split(":", 1)
                        out[k.strip()] = v.strip()
        return out

    def solid(self, value, where):
        """A colour value that must be one solid hex (a var(--x) token or #rrggbb), never translucent or a gradient."""
        m = re.fullmatch(r"var\(--([a-z0-9-]+)\)|(#[0-9a-fA-F]{6})", value or "")
        self.assertTrue(m, f"{where}: {value!r} is not a solid colour, so its contrast depends on the band behind it")
        return self.var(m.group(1)) if m.group(1) else m.group(2)

    def test_bottom_contrast(self):
        """Not-posted paper cards and the reader's Back-to-the-town link sit on the band gradient: both need solid
        backgrounds so every text on them reaches 4.5:1 whatever the band (Builds 1-8)."""
        bands = sorted({int(x) for x in re.findall(r"\.band-(\d+)\s*\{", self.css)})
        self.assertTrue(bands)
        card = self.solid(self.decls(".paper.slot").get("background"), ".paper.slot background")
        texts = {
            "not posted yet": self.solid(self.decls(".missing > p").get("color"), ".missing > p color"),
            "member name": self.solid(self.decls(".paper.slot a").get("color"), ".paper.slot a color"),
            "host name": self.solid(self.decls(".pd-host").get("color"), ".pd-host color"),
        }
        link = self.decls(".back-embed a")
        pill = self.solid(link.get("background"), ".back-embed a background")
        texts_link = self.solid(link.get("color"), ".back-embed a color")
        # no band-specific override may change the link colour back to one tuned for the gradient
        for sel in (".dark ~ .bp-body .back-embed a", ".bp-body.dark .back-embed a"):
            over = self.decls(sel).get("color")
            if over:
                self.assertGreaterEqual(ratio(self.solid(over, sel), pill), 4.5, sel)
        for n in bands:
            for what, col in texts.items():
                self.assertGreaterEqual(ratio(col, card), 4.5, f"band-{n} paper card: {what}")
            self.assertGreaterEqual(ratio(texts_link, pill), 4.5, f"band-{n} back-to-the-town link")


URL_ATTR = re.compile(r'<(?:link|script|img|source)\b[^>]*?\b(?:href|src)="([^"]*)"', re.I)
CSS_URL = re.compile(r"url\(\s*['\"]?([^'\")]+)['\"]?\s*\)|@import\s+['\"]?([^'\";\s]+)", re.I)


def is_relative(u):
    return not re.match(r"^(?:[a-z][a-z0-9+.-]*:|//)", u.strip(), re.I) or u.startswith("data:")


class NoExternalAssets(unittest.TestCase):
    """GUARD (passes on main): the Maze site loads fonts from fonts.googleapis.com; the archive must not."""

    def test_no_external_assets(self):
        bad = []
        for p in ARCHIVE.rglob("*.html"):
            for u in URL_ATTR.findall(p.read_text(encoding="utf-8")):
                if not is_relative(u):
                    bad.append((str(p.relative_to(ARCHIVE)), u))
        for p in ARCHIVE.glob("*.css"):
            for a, b in CSS_URL.findall(p.read_text(encoding="utf-8")):
                u = a or b
                if not is_relative(u):
                    bad.append((p.name, u))
        self.assertEqual(bad, [])

    def test_fonts_self_hosted(self):
        css = (ARCHIVE / "archive.css").read_text(encoding="utf-8")
        files = re.findall(r"url\((fonts/[^)]+)\)", css)
        self.assertEqual(len(files), 7, "7 @font-face files")
        total = 0
        for f in files:
            p = ARCHIVE / f
            self.assertTrue(p.is_file(), f"{f} missing (a mistyped url() passes T06)")
            total += p.stat().st_size
        self.assertLessEqual(total, 350_000, f"fonts are {total} bytes")
        self.assertTrue((ARCHIVE / "fonts" / "OFL.txt").is_file())
        for fam in ("Alfa Slab One", "IM Fell English", "IM Fell English SC", "Spectral"):
            self.assertIn(f'font-family: "{fam}"', css)
        self.assertLessEqual((ARCHIVE / "archive.css").stat().st_size, 30_000)

    def test_build_page_weight(self):
        for f in BUILDS:
            self.assertLessEqual(f.stat().st_size, 120_000, f.name)


MAZE_WORDS = [r"\bmaze\b", r"\bring\b", r"\brings\b", r"\bpath 0", r"\breveries\b", r"\brings walked\b"]


class NoMazeWords(unittest.TestCase):
    def test_no_maze_words(self):
        """Generated text outside .team-text (the team's own words are copied exactly and may say anything)."""
        hits = []
        for p in ARCHIVE.rglob("*.html"):
            pg = Page(p.read_text(encoding="utf-8"))
            for t in pg.free + [pg.title]:
                if t.strip().startswith("TODO (team):"):
                    continue  # draft-only note to the team (--release leaves it out); it must name what the old intro said
                for pat in MAZE_WORDS:
                    if re.search(pat, t, re.I):
                        hits.append((str(p.relative_to(ARCHIVE)), t.strip()[:80], pat))
        self.assertEqual(hits, [])

    def test_ui_strings_have_none(self):
        import ui_strings
        for k, (tpl, prov) in ui_strings.UI.items():
            if prov == "draft-todo":
                continue  # shown only by --draft, read by hand: "the old one talks about the maze"
            for pat in MAZE_WORDS:
                self.assertIsNone(re.search(pat, tpl, re.I), f"ui_strings[{k}] = {tpl!r}")

    def test_word_filter_is_word_anchored(self):
        self.assertFalse(any(re.search(p, "during the string spring bring", re.I) for p in MAZE_WORDS))
        self.assertTrue(re.search(MAZE_WORDS[0], "The Maze", re.I))


class HistorySafeJs(unittest.TestCase):
    """Review item 28: archive.js is the only poster of logan:esc / logan:close and the only file that moves the frame."""
    FORBIDDEN = ["pushState", "replaceState", "location.hash =", "location.hash=", "location.href =", "location.href=", "location.assign("]
    ONLY_ARCHIVE_JS = ["postMessage", "window.open", 'target="_blank"', "target='_blank'", "_blank"]

    def test_history_safe_js(self):
        files = sorted(ARCHIVE.glob("*.js"))
        self.assertIn("archive.js", [f.name for f in files])
        for f in files:
            t = f.read_text(encoding="utf-8")
            for s in self.FORBIDDEN:
                self.assertNotIn(s, t, f"{f.name} uses {s}")
            if f.name != "archive.js":
                for s in self.ONLY_ARCHIVE_JS:
                    self.assertNotIn(s, t, f"{f.name} uses {s}")
        t = (ARCHIVE / "archive.js").read_text(encoding="utf-8")
        for s in ("pushState", "location.assign("):
            self.assertNotIn(s, t)

    def test_member_details_open_server_side(self):
        for p in (ARCHIVE / "members").glob("*.html"):
            for tag in re.findall(r'<details class="build-full"[^>]*>', p.read_text(encoding="utf-8")):
                self.assertIn(" open", tag, p.name)


if __name__ == "__main__":
    unittest.main()
