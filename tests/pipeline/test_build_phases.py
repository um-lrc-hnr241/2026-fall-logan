"""Build phases: Build 7 reads as posted (6 of 6) and Build 8 as posted (6 of 6), neither as being written or Coming, in the built builds index and a member page (Ian's Build 8 is posted, no "Not posted yet").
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
    def check_not_pending(self, *chunks):
        for c in chunks:
            self.assertNotIn("phase-writing", c)
            self.assertNotIn("being written", c)
            self.assertNotIn("Coming", c)

    def test_builds_index(self):
        h = (ARCHIVE / "index.html").read_text()
        self.assertIn("Build 7</", h, "no Build 7 card")
        self.assertIn("Build 8</", h, "no Build 8 card")
        seven, eight = chunk(h, "Build 7</"), chunk(h, "Build 8</")
        self.assertIn("6 of 6 posted", seven)
        self.assertIn("6 of 6 posted", eight)
        self.assertNotIn("phase-notstarted", eight)
        self.assertNotIn("Not started", eight)
        self.check_not_pending(seven, eight)

    def test_member_page(self):
        h = (ARCHIVE / "members" / "ian.html").read_text()
        # Build 7 is an article that runs up to the Build 8 slot, so slice by position, not by chunk().
        seven = h[h.index('id="build-7"'):h.index('id="build-8"')]
        eight = h[h.index('id="build-8"'):]
        self.assertNotIn("Not posted yet", seven)
        self.assertNotIn("Not posted yet", eight)  # Ian's Build 8 is posted
        self.assertIn("Together, the six principles", eight)
        self.check_not_pending(seven, eight)


if __name__ == "__main__":
    unittest.main()
