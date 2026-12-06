"""P3-09b: every shipped host quote is a verbatim substring of its own source file, within the overhead cap, and generated (not hand-written)."""

import json
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import pipeline_quotes as pq  # noqa: E402
import quote_candidates as qc  # noqa: E402

DATA = json.loads((ROOT / "data" / "quotes.json").read_text(encoding="utf-8"))
CONTENT = json.loads((ROOT / "content" / "quotes.json").read_text(encoding="utf-8"))
CURLY = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"'})


def squash(t):
    return re.sub(r"\s+", " ", t.replace("*", "").translate(CURLY)).strip()


class ShippedQuotes(unittest.TestCase):
    def test_nineteen_approved_across_six_members(self):
        self.assertEqual(sorted(DATA), ["aaron", "ian", "jonah", "kaylee", "neve", "noah"])
        self.assertEqual(sum(len(v) for v in DATA.values()), 19)
        self.assertEqual(len(DATA["jonah"]), 4)
        self.assertFalse(any("only kind of choice that truly tests freedom" in i["text"] for v in DATA.values() for i in v))

    def test_every_shipped_quote_is_verbatim_in_its_source_file(self):
        for stem, items in DATA.items():
            for it in items:
                src = squash((ROOT / "content" / it["file"]).read_text(encoding="utf-8"))
                self.assertTrue(it["file"].endswith(f"{stem}.md"), it)
                self.assertIn(squash(it["text"]), src, f"{stem}: not verbatim: {it['text']}")
                self.assertLessEqual(len(it["text"]), pq.OVERHEAD_MAX, it["text"])

    def test_data_is_exactly_what_the_pipeline_generates(self):
        self.assertEqual(DATA, pq.to_data(ROOT, CONTENT))
        self.assertEqual([], pq.check_data(ROOT, DATA, CONTENT))

    def test_overhead_cap_rejects_a_long_approved_quote(self):
        q = next(x for x in CONTENT if x["approved"])
        long_text = next(t for _, _, _, _, t in pq.own_blocks(ROOT, q["stem"]) if len(pq.norm(t)) > 130)
        bad = dict(q, text=long_text, source_ref=next(b[0] for b in pq.own_blocks(ROOT, q["stem"]) if b[4] == long_text))
        self.assertTrue(any("overhead card" in p for p in pq.check_quote(ROOT, bad)))
        self.assertFalse(any("overhead card" in p for p in pq.check_quote(ROOT, dict(bad, approved=False))))

    def test_selection_tool_refuses_an_invented_quote(self):
        d = Path(tempfile.mkdtemp())
        shutil.copytree(ROOT / "content", d / "content")
        with self.assertRaises(ValueError):
            qc.approve_selection(d, {"ian": ["This sentence was never written by anyone at all."]})


if __name__ == "__main__":
    unittest.main()
