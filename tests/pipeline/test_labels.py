"""Archive labels (R8 grader fit, rows Q1/Q11/Q13, risks R2-R4).

Build 2 shows as "Introduction (Build 2)", Build 6 as "Conclusion (Build 6)", and Build 8 is individual everywhere:
archive home card, team page, builds/build-8.html, member pages. The archive home renders the team's introduction and
no TODO text. Checks the committed archive/ (test_pipeline's Rehearsal test proves it is current).
"""

import json
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import ROOT, Page, norm  # noqa: E402

ARCHIVE = ROOT / "archive"
CONTENT = ROOT / "content"
STEMS = [m["stem"] for m in json.loads((CONTENT / "members.json").read_text(encoding="utf-8"))]


def text(rel):
    return (ARCHIVE / rel).read_text(encoding="utf-8")


def card(idx, n):
    """The archive-home card whose heading links to Build n."""
    for c in re.findall(r'<li class="build-card[^"]*">.*?</li>(?=<li class="build-card|</ul>)', idx, re.S):
        if re.search(rf'href="(team\.html#build-{n}|builds/build-{n}\.html)"', c):
            return c
    raise AssertionError(f"no card for Build {n}")


class Labels(unittest.TestCase):
    def test_index_cards(self):
        idx = text("index.html")
        self.assertIn('<h3><a href="team.html#build-2">Introduction (Build 2)</a></h3>', idx)
        self.assertIn('<h3><a href="team.html#build-6">Conclusion (Build 6)</a></h3>', idx)
        c8 = card(idx, 8)
        self.assertIn('href="builds/build-8.html"', c8)
        self.assertIn("Individual", c8)
        self.assertNotIn("Team", c8)
        self.assertNotIn("team.html#build-8", idx)
        self.assertIn("Team Builds 2 and 6", idx)

    def test_team_page_headings(self):
        t = text("team.html")
        h2 = re.findall(r"<h2>(.*?)</h2>", t)
        self.assertIn("Introduction (Build 2)", h2)
        self.assertIn("Conclusion (Build 6)", h2)
        self.assertNotIn("Build 8", t)
        self.assertNotIn('id="build-8"', t)

    def test_build8_page_is_individual(self):
        t = text("builds/build-8.html")
        eyebrow = re.search(r'<p class="eyebrow">(.*?)</p>', t).group(1)
        self.assertIn("Build 8 · Individual · Due Dec 18", eyebrow)
        self.assertNotIn("Team ·", t)

    def test_member_pages_build8_individual_slot_at_end(self):
        for s in STEMS:
            t = text(f"members/{s}.html")
            slot = re.search(r'<section class="paper slot build-slot coming" id="build-8"><h3>Build 8</h3><p>(.*?)</p>', t)
            self.assertTrue(slot, s)
            self.assertEqual(slot.group(1), "Coming · due Dec 18", s)
            self.assertNotIn("team.html#build-8", t, s)
            self.assertEqual(re.findall(r'id="(build-\d)"', t)[-1], "build-8", f"{s}: Build 8 is the last Build")
            self.assertIn("<h3>Introduction (Build 2)</h3>", t, s)
            self.assertIn("<h3>Conclusion (Build 6)</h3>", t, s)

    def test_site_table_and_town(self):
        site = json.loads((CONTENT / "site.json").read_text(encoding="utf-8"))
        kinds = {b["n"]: b["kind"] for b in site["builds"]}
        self.assertEqual(kinds, {1: "individual", 2: "team", 3: "individual", 4: "individual", 5: "individual",
                                 6: "team", 7: "individual", 8: "individual"})
        self.assertFalse((CONTENT / "team" / "build-8.md").exists())
        town = {p["id"]: p for p in json.loads((ROOT / "data" / "town.json").read_text(encoding="utf-8"))["places"]}
        self.assertEqual(town["build-8"]["href"], "archive/builds/build-8.html")
        self.assertNotIn("team", town["build-8"]["members"])

    def test_old_member_build8_links_go_to_member_pages(self):
        r = {x["from"]: x["to"] for x in json.loads((CONTENT / "redirects.json").read_text(encoding="utf-8"))}
        for s in STEMS:
            self.assertEqual(r[f"{s}.html#build-8"], f"archive/members/{s}.html#build-8")


class IndexIntro(unittest.TestCase):
    def test_team_intro_renders_and_no_todo(self):
        idx = text("index.html")
        self.assertNotIn("TODO", idx)
        self.assertNotIn("todo-box", idx)
        site = json.loads((CONTENT / "site.json").read_text(encoding="utf-8"))
        intro = site["team_intro"]
        self.assertTrue(intro)
        pg = Page(idx)
        shown = [t for t in pg.team if t["src"] == "site.json#team_intro"]
        self.assertEqual(len(shown), 1)
        self.assertEqual(norm(shown[0]["text"]), norm(intro))
        self.assertIn("Each building in our town is one of our eight Builds", shown[0]["text"])


if __name__ == "__main__":
    unittest.main()
