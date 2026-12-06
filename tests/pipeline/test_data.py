"""WP3 tests (plan 06 tests 4, 5, 6, 9 plus the quote-gate fixtures and the town.json writer).

Run: python3 -m unittest discover -s tests/pipeline -v      (light; no `heavy` needed)
"""

import copy
import json
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import ROOT, norm, run_build, temp_copy, tree_digest  # noqa: E402

sys.path.insert(0, str(ROOT / "tools"))
import build_site  # noqa: E402
import pipeline_fields  # noqa: E402
import pipeline_quotes as pq  # noqa: E402

OWNED = pipeline_fields.OWNED
J = lambda p: json.loads(Path(p).read_text(encoding="utf-8"))  # noqa: E731


def strip_owned(town, only_ids=None):
    t = copy.deepcopy(town)
    for p in t["places"]:
        for k in OWNED:
            p.pop(k, None)
    return t


def places(town):
    return {p["id"]: p for p in town["places"]}


class QuoteGate(unittest.TestCase):
    """Plan 06 test 4 and the master 3.3 fixtures: wrong host, unapproved, invented."""

    @classmethod
    def setUpClass(cls):
        cls.quotes = J(ROOT / "content" / "quotes.json")

    def test_candidates_exist_valid_and_only_jonahs_selection_approved(self):
        sys.path.insert(0, str(ROOT / "tools"))
        import quote_candidates as qc  # noqa: E402
        self.assertGreaterEqual(len(self.quotes), 12)
        for stem in ("aaron", "ian", "jonah", "kaylee", "neve", "noah"):
            self.assertGreaterEqual(len([q for q in self.quotes if q["stem"] == stem]), 2, stem)
        chosen = {(s, pq.norm(t)) for s, ts in qc.APPROVED_SELECTION.items() for t in ts}
        for q in self.quotes:
            self.assertEqual(q["approved"], (q["stem"], pq.norm(q["text"])) in chosen, "only Jonah's selection is approved: " + q["text"])
            self.assertEqual(pq.check_quote(ROOT, q), [], q["text"])

    def test_one_changed_letter_fails(self):
        q = dict(self.quotes[0])
        i = q["text"].index("e")
        q["text"] = q["text"][:i] + "x" + q["text"][i + 1:]
        self.assertTrue(pq.check_quote(ROOT, q))

    def test_invented_quote_fails(self):
        q = {"stem": "jonah", "text": "Consciousness is a lantern that we carry down every street of the town.",
             "source_ref": "builds/jonah.md#build-3", "approved": True}
        self.assertTrue(any("verbatim" in p for p in pq.check_quote(ROOT, q)))

    def test_wrong_host_quote_fails(self):
        q = next(x for x in self.quotes if x["stem"] == "ian")
        bad = dict(q, stem="kaylee", source_ref="builds/kaylee.md#build-3")
        self.assertTrue(pq.check_quote(ROOT, bad))
        self.assertTrue(pq.check_all(ROOT, [bad]))
        data = {"kaylee": [{"text": q["text"], "source": "Build 3", "href": "x", "file": "builds/kaylee.md"}]}
        self.assertTrue(pq.check_data(ROOT, data, [dict(q, approved=True)]))

    def test_unapproved_quote_cannot_reach_data(self):
        q = self.quotes[0]
        data = {q["stem"]: [{"text": q["text"], "source": "x", "href": "x", "file": "x"}]}
        self.assertTrue(pq.check_data(ROOT, data, self.quotes))                    # approved:false
        none = [dict(x, approved=False) for x in self.quotes]
        self.assertEqual(pq.to_data(ROOT, none), {})                               # nothing approved -> {}
        self.assertEqual(J(ROOT / "data" / "quotes.json"), pq.to_data(ROOT, self.quotes))
        self.assertEqual(pq.check_data(ROOT, pq.to_data(ROOT, [dict(q, approved=True)]), [dict(q, approved=True)]), [])

    def test_blockquote_passage_and_list_never_qualify(self):
        # Noah's journal quotes Heraclitus in a '>' block; none of that text may validate as a quote
        j = (ROOT / "content" / "journals" / "noah.md").read_text(encoding="utf-8")
        quoted = [ln[2:].strip() for ln in j.splitlines() if ln.startswith("> ")]
        self.assertTrue(quoted, "fixture expects a blockquote in noah.md")
        for t in quoted:
            q = {"stem": "noah", "text": t, "source_ref": "journals/noah.md#x", "approved": True}
            self.assertTrue(pq.check_quote(ROOT, q), t[:40])
        for stem in ("ian", "jonah", "kaylee", "neve"):                              # a passage: line
            for line in (ROOT / "content" / "builds" / f"{stem}.md").read_text(encoding="utf-8").splitlines():
                if line.startswith("passage:"):
                    q = {"stem": stem, "text": line[8:].strip()[:150], "source_ref": f"builds/{stem}.md#build-1", "approved": True}
                    self.assertTrue(pq.check_quote(ROOT, q))
                    return

    def test_quote_marks_rejected(self):
        q = dict(self.quotes[0], text="He said “the whole thing is a loop” and then walked out of the room.")
        self.assertTrue(pq.check_quote(ROOT, q))

    def test_build_fails_on_invalid_quote(self):
        d = temp_copy()
        f = d / "content" / "quotes.json"
        qs = J(f)
        qs[0]["text"] = "This sentence was never written by anyone on the team at all."
        f.write_text(json.dumps(qs), encoding="utf-8")
        with self.assertRaises(RuntimeError) as cm:
            run_build(d)
        self.assertIn("quote validation failed", str(cm.exception))

    def test_approved_quote_flows_to_data_with_source(self):
        d = temp_copy()
        f = d / "content" / "quotes.json"
        qs = [dict(x, approved=False) for x in J(f)]
        short = next(x for x in qs if len(x["text"]) <= pq.OVERHEAD_MAX)
        qs.remove(short)
        qs.insert(0, short)
        qs[0]["approved"] = True                 # fixture copy only
        f.write_text(json.dumps(qs), encoding="utf-8")
        run_build(d)
        out = J(d / "data" / "quotes.json")
        stem = qs[0]["stem"]
        self.assertEqual(list(out), [stem])
        e = out[stem][0]
        self.assertEqual(norm(e["text"]), norm(qs[0]["text"]))
        self.assertTrue(e["href"].startswith(f"archive/members/{stem}.html#"))
        self.assertTrue(e["file"].endswith(f"{stem}.md"))
        self.assertEqual(pq.check_data(d, out, qs), [])

    def test_candidate_tool_keeps_approvals_and_is_idempotent(self):
        d = temp_copy()
        f = d / "content" / "quotes.json"
        qs = [dict(x, approved=False) for x in J(f)]
        qs[0]["approved"] = True
        f.write_text(json.dumps(qs, indent=1), encoding="utf-8")
        for _ in range(2):
            subprocess.run([sys.executable, str(d / "tools" / "quote_candidates.py"), "--root", str(d)], check=True, capture_output=True)
        self.assertEqual([q["approved"] for q in J(f)].count(True), 1)
        self.assertEqual(len(J(f)), len(qs))


class TownFields(unittest.TestCase):
    """Plan 06 tests 5 and 6 for data/town.json, plus the validator."""

    def test_committed_fields_match_the_content(self):
        m = build_site.load_model(ROOT)
        town = J(ROOT / "data" / "town.json")
        want = pipeline_fields.compute(m)
        by = places(town)
        for pid, f in want.items():
            for k, v in f.items():
                self.assertEqual(by[pid][k], v, f"{pid}.{k}")

    def test_hrefs_per_convention(self):
        by = places(J(ROOT / "data" / "town.json"))
        for n in (1, 3, 4, 5, 7, 8):
            self.assertEqual(by[f"build-{n}"]["href"], f"archive/builds/build-{n}.html")
        for n in (2, 6):
            self.assertEqual(by[f"build-{n}"]["href"], f"archive/team.html#build-{n}")
        self.assertEqual(by["gate"]["href"], "archive/index.html")
        for p in by.values():
            self.assertFalse(p["href"].startswith(("/", "http")), p["id"])
            for pp in p.get("papers", []):
                self.assertFalse(pp["href"].startswith("/"))

    def test_status_missing_and_papers(self):
        by = places(J(ROOT / "data" / "town.json"))
        self.assertEqual(by["build-5"]["missing"], ["aaron", "ian", "noah"])
        self.assertEqual([p["member"] for p in by["build-1"]["papers"]], ["ian", "jonah", "kaylee", "neve"])
        self.assertEqual(by["build-7"]["status"], "coming")
        self.assertEqual(by["build-8"]["status"], "coming")
        self.assertEqual(by["build-2"]["status"], "open")

    def test_idempotent_and_structure_preserved(self):
        d = temp_copy()
        original = J(d / "data" / "town.json")
        run_build(d)
        first = tree_digest(d)
        town = J(d / "data" / "town.json")
        run_build(d)
        self.assertEqual(first, tree_digest(d), "second run changed something")
        self.assertEqual(strip_owned(original), strip_owned(town))
        self.assertEqual(original, town)

    def test_non_pipeline_fields_survive_and_pipeline_fields_are_fixed(self):
        d = temp_copy()
        f = d / "data" / "town.json"
        t = J(f)
        for p in t["places"]:
            p["status"] = "bogus"
            p["extra-key"] = {"a": [1, 2]}
            if "papers" in p:
                p["papers"] = [{"junk": 1}]
        t["bounds"]["x"] = [-61, 61]
        f.write_text(json.dumps(t), encoding="utf-8")
        run_build(d)
        fixed = J(f)
        self.assertEqual(strip_owned(fixed), strip_owned(t))                        # everything else preserved
        repo = J(ROOT / "data" / "town.json")["places"]
        self.assertEqual(repo, [{k: v for k, v in p.items() if k != "extra-key"} for p in fixed["places"]])

    def test_unknown_place_is_an_error(self):
        d = temp_copy()
        f = d / "data" / "town.json"
        t = J(f)
        t["places"] = [p for p in t["places"] if p["id"] != "build-3"]
        f.write_text(json.dumps(t), encoding="utf-8")
        with self.assertRaises(RuntimeError):
            run_build(d)

    def test_build7_in_one_step_updates_town_and_manifest(self):
        d = temp_copy()
        f = d / "content" / "builds" / "ian.md"
        f.write_text(f.read_text(encoding="utf-8").rstrip("\n") + "\n\n## Build 7\ndue: Dec 11\nabout: x\n\nREHEARSAL-DUMMY paragraph one.\n", encoding="utf-8")
        run_build(d, "--release")
        by = places(J(d / "data" / "town.json"))
        self.assertEqual(by["build-7"]["status"], "open")
        self.assertEqual([p["member"] for p in by["build-7"]["papers"]], ["ian"])
        self.assertEqual(by["build-7"]["missing"], ["aaron", "jonah", "kaylee", "neve", "noah"])
        self.assertEqual(by["build-8"]["status"], "coming")
        self.assertIn("build-7-ian", [r["id"] for r in J(d / "archive" / "manifest.json")])

    def test_validator_with_hrefs(self):
        r = subprocess.run([sys.executable, "-I", str(ROOT / "tools" / "validate_town.py"), "--hrefs", str(ROOT)],
                           capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_validator_with_hrefs_after_write_in_a_copy(self):
        d = temp_copy()
        import shutil
        shutil.copytree(ROOT / "archive", d / "archive", dirs_exist_ok=True)
        run_build(d)
        r = subprocess.run([sys.executable, "-I", str(d / "tools" / "validate_town.py"), "--hrefs", str(d)],
                           capture_output=True, text=True, cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


class Manifest(unittest.TestCase):
    def test_manifest_shape_and_counts(self):
        rows = J(ROOT / "archive" / "manifest.json")
        self.assertEqual(len(rows), 17)                                          # 15 individual + Builds 2 and 6
        self.assertEqual(len([r for r in rows if r["member"] == "team"]), 2)
        for r in rows:
            self.assertEqual(set(r), {"id", "build", "member", "title", "url", "source", "source_ref", "first_hash"})
            self.assertEqual(len(r["first_hash"]), 64)
            self.assertFalse(r["url"].startswith("/"))
        self.assertEqual(len({r["id"] for r in rows}), 17)

    def test_first_hash_is_the_normalized_first_paragraph(self):
        import hashlib
        m = build_site.load_model(ROOT)
        b = m.papers[3]["jonah"]
        row = next(r for r in J(ROOT / "archive" / "manifest.json") if r["id"] == "build-3-jonah")
        first = next(t for k, t in b["blocks"] if k == "p")
        self.assertEqual(row["first_hash"], hashlib.sha256(norm(first).encode()).hexdigest())

    def test_manifest_urls_resolve_to_archive_anchors(self):
        for r in J(ROOT / "archive" / "manifest.json"):
            page, _, frag = r["url"].partition("#")
            html = (ROOT / page).read_text(encoding="utf-8")
            self.assertIn(f'id="{frag}"', html, r["id"])


class ReleaseReport(unittest.TestCase):
    """Plan 06 test 9."""

    def test_release_report_lists_gaps_and_has_no_todo(self):
        d = temp_copy()
        f = d / "content" / "quotes.json"
        f.write_text(json.dumps([dict(x, approved=False) for x in J(f)]), encoding="utf-8")
        out = run_build(d, "--release")
        for p in (d / "archive").rglob("*.html"):
            self.assertNotIn("TODO", p.read_text(encoding="utf-8"), p.name)
        for needle in ("introduction by Noah Lowenthal", "Build 7", "Build 8: no papers yet",
                       "no paper from Aaron Mendoza", "no approved quote for Jonah Herman"):
            self.assertIn(needle, out)

    def test_report_drops_a_quote_line_once_approved(self):
        d = temp_copy()
        f = d / "content" / "quotes.json"
        qs = [dict(x, approved=False) for x in J(f)]
        stem = qs[0]["stem"]
        for q in qs:
            if q["stem"] == stem and len(q["text"]) <= pq.OVERHEAD_MAX:
                q["approved"] = True
        f.write_text(json.dumps(qs), encoding="utf-8")
        self.assertNotIn(f"host-{stem}:", run_build(d, "--release"))


if __name__ == "__main__":
    unittest.main()
