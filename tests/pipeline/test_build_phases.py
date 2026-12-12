"""Build phases: Build 7 reads as posted (5 of 6), Build 8 as not started, in the built builds index and a member page.
Run: python3 -P -m unittest discover -s tests/pipeline -p 'test_build_phases.py'
"""
import re
import unittest
from pathlib import Path

ARCHIVE = Path(__file__).resolve().parents[2] / "archive"


def chunk(html, marker):
    """The element (card or slot) that holds `marker`, from its opening tag to the next card/slot."""
    i = html.index(marker)
    start = max(html.rfind("<li ", 0, i), html.rfind("<section ", 0, i))
    end = min(e for e in (html.find("</li>", i), html.find("</section>", i)) if e > 0)
    return html[start:end]


class BuildPhases(unittest.TestCase):
    def check(self, html, seven, eight):
        a, b = chunk(html, seven), chunk(html, eight)
        self.assertNotIn("phase-writing", a)
        self.assertNotIn("being written", a)
        self.assertIn("phase-notstarted", b)
        self.assertIn("Not started", b)
        self.assertNotIn("Coming", a + b)

    def test_builds_index(self):
        h = (ARCHIVE / "index.html").read_text()
        self.assertIn("5 of 6 posted", chunk(h, "Build 7</"))
        self.check(h, "Build 7</", "Build 8</") if "Build 7</" in h else self.fail("no Build 7 card")

    def test_member_page(self):
        h = (ARCHIVE / "members" / "ian.html").read_text()
        self.check(h, 'id="build-7"', 'id="build-8"')


if __name__ == "__main__":
    unittest.main()
