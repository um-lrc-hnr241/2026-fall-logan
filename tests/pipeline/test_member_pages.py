"""WP5b / WP5c: member pages, index, team, Dreams and Cornerstone in the Maze look (p2-05 sections 2, 5, 6). Plain unittest, no browser.

Run with: python3 -P -m unittest discover -s tests/pipeline -p 'test_member_pages.py'
Fail-before on main 556a1fe (and on WP5a 075ee93): every test here looks for markup the old pages do not have
(.fact cards, essay-card/details, journal trail li.rev, build cards, path cards, the reveal slider, units-data).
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
MEMBERS = json.loads((CONTENT / "members.json").read_text(encoding="utf-8"))
STEMS = [m["stem"] for m in MEMBERS]


def text(p):
    return (ARCHIVE / p).read_text(encoding="utf-8")


class MemberPages(unittest.TestCase):
    def test_head_facts_and_host(self):
        for m in MEMBERS:
            t = text(f"members/{m['stem']}.html")
            self.assertIn('<section class="page-head path-head band-1">', t)
            self.assertEqual(t.count('<div class="fact">'), len(m["facts"]), m["stem"])
            self.assertIn('class="hostline"', t)
            self.assertIn('<main id="main" class="maze">', t)

    def test_every_build_is_an_open_details_inside_its_card(self):
        with_cards = 0
        for m in MEMBERS:
            t = text(f"members/{m['stem']}.html")
            cards = re.findall(r'<article class="paper essay-card" id="(build-\d)">', t)
            with_cards += bool(cards)       # a member with no posted paper (aaron) has only slots
            self.assertEqual(len(re.findall(r'<details class="build-full" open>', t)), len(cards), m["stem"])
            self.assertEqual(len(re.findall(r"<details", t)), len(cards), m["stem"])
        self.assertGreaterEqual(with_cards, 4)
        jonah = text("members/jonah.html")
        self.assertIn('<article class="paper essay-card" id="build-3">', jonah)   # the anchor "More from Jonah" links to

    def test_journal_is_an_alternating_trail_with_all_ids(self):
        total = 0
        for m in MEMBERS:
            t = text(f"members/{m['stem']}.html")
            lis = re.findall(r'<li class="rev ([lr])"><article class="entry" id="(journal-[^"]+)"', t)
            self.assertEqual([s for s, _ in lis], [("l", "r")[i % 2] for i in range(len(lis))], m["stem"])
            self.assertEqual(len({i for _, i in lis}), len(lis))
            total += len(lis)
            self.assertEqual(Page(t).ids >= {i for _, i in lis}, True)
        self.assertEqual(total, 51)

    def test_team_builds_link_to_team_page(self):
        t = text("members/jonah.html")
        for n in (2, 6):
            self.assertIn(f'<a href="../team.html#build-{n}">', t)
        self.assertNotIn("../team.html#build-8", t)   # Build 8 is individual: its own slot on the member page

    def test_back_to_town_for_embed_on_every_page(self):
        for p in ARCHIVE.rglob("*.html"):
            if p.name == "index.html" and p.parent != ARCHIVE:
                continue
            self.assertEqual(p.read_text(encoding="utf-8").count('class="back-embed"'), 1, str(p))

    def test_member_js_logic_is_in_archive_js(self):
        js = (ARCHIVE / "archive.js").read_text(encoding="utf-8")
        self.assertIn("details.build-full", js)
        self.assertIn("hashchange", js)


class IndexAndTeam(unittest.TestCase):
    def test_index_has_eight_build_cards_and_six_member_cards(self):
        t = text("index.html")
        self.assertEqual(t.count('<li class="build-card'), 8)
        self.assertEqual(t.count('class="path-card"'), 6 + 3)     # six members + team, dreams, cornerstone
        pg = Page(t)
        self.assertTrue({"papers", "members", "more"} <= pg.ids)
        self.assertIn("Coming · due Dec 11", t)
        self.assertIn('href="builds/build-5.html#jonah"', t)

    def test_team_page_order_and_cards(self):
        t = text("team.html")
        order = [i for i in re.findall(r'id="([^"]+)"', t) if i in ("dream-1", "build-2", "dream-2", "build-6", "build-8")]
        self.assertEqual(order, ["dream-1", "build-2", "dream-2", "build-6"])
        self.assertIn('class="plate header-plate"', t)
        self.assertEqual(t.count('class="team-build paper'), 2)


class DreamsAndCornerstone(unittest.TestCase):
    def test_dreams_reveal_markup(self):
        t = text("dreams.html")
        self.assertRegex(t, r'<div class="reveal-handle" id="handle" role="slider" tabindex="0"[^>]*aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"')
        self.assertEqual(len(re.findall(r'<img class="reveal-(?:base|dream)"[^>]* alt="[^"]{20,}"', t)), 2)
        self.assertIn('id="dream-it"', t)
        self.assertIn('<link rel="stylesheet" href="dreams.css">', t)
        self.assertIn('<script src="dreams.js" defer></script>', t)
        self.assertIn('id="loupe"', t)
        for f in ("dreams.css", "dreams.js"):
            self.assertTrue((ARCHIVE / f).is_file())

    def test_cornerstone_units_json_matches_content(self):
        t = text("cornerstone.html")
        m = re.search(r'<script type="application/json" id="units-data">(.*?)</script>', t, re.S)
        self.assertTrue(m)
        data = json.loads(m.group(1))
        bib = json.loads((CONTENT / "bibliography.json").read_text(encoding="utf-8"))
        self.assertEqual([u["id"] for u in data["units"]], [u["id"] for u in bib["units"]])
        self.assertEqual(data["extra"]["id"], bib["extra"]["id"])
        self.assertEqual(data["bib_keys"], bib["bib_keys"])
        cites = [c for u in data["units"] + [data["extra"]] for c in u["cites"] if c.get("href")]
        self.assertTrue(cites)
        for c in cites:   # rewritten to archive-relative pages that exist
            page = c["href"].split("#")[0]
            self.assertTrue((ARCHIVE / page).is_file(), c["href"])
            self.assertTrue(page.startswith(("members/", "builds/", "team.html")), c["href"])
        self.assertIn('<script src="cornerstone.js" defer></script>', t)
        self.assertTrue((ARCHIVE / "cornerstone.js").is_file())
        self.assertEqual(t.count('class="unit paper"'), 12)

    def test_cornerstone_js_has_no_unit_tables(self):
        js = (ARCHIVE / "cornerstone.js").read_text(encoding="utf-8")
        self.assertNotIn("var UNITS = [", js)
        self.assertIn("units-data", js)


if __name__ == "__main__":
    unittest.main()
