"""WP2 pipeline tests: fidelity, counts, no invented text, links, idempotence, Build 7/8 rehearsal, release mode.

Run: python3 -m unittest discover -s tests/pipeline -v      (light; no `heavy` needed)
"""

import json
import re
import sys
import unittest
from pathlib import Path
from urllib.parse import unquote, urldefrag, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import (ROOT, Page, find_maze_src, flatten_json, norm, parse, run_build, temp_copy, tree_digest)  # noqa: E402

sys.path.insert(0, str(ROOT / "tools"))
import ui_strings  # noqa: E402

ARCHIVE = ROOT / "archive"
CONTENT = ROOT / "content"
STEMS = ["aaron", "ian", "jonah", "kaylee", "neve", "noah"]
NAMES = {m["stem"]: m["name"] for m in json.loads((CONTENT / "members.json").read_text(encoding="utf-8"))}


# ---- an independent source scanner (does not use tools/lib_parse.py) ----

def scan_builds(path):
    """{n: {'meta': {...}, 'paras': [...], 'h4': [...]}} straight from the markdown lines."""
    out, cur = {}, None
    para = []

    def close():
        nonlocal para
        if para and cur is not None:
            cur["paras"].append(" ".join(para))
        para = []

    for raw in Path(path).read_text(encoding="utf-8").splitlines():
        m = re.match(r"## Build (\d+)\s*$", raw)
        if m:
            close()
            cur = out.setdefault(int(m.group(1)), {"meta": {}, "paras": [], "h4": []})
            continue
        if cur is None or raw.startswith("# "):
            continue
        k = re.match(r"(due|about|passage-label|passage|title|pull): ?(.*)$", raw)
        if k and not cur["paras"] and not para:
            cur["meta"][k.group(1)] = k.group(2).strip()
        elif raw.startswith("### "):
            close()
            cur["h4"].append(raw[4:].strip())
        elif not raw.strip():
            close()
        else:
            para.append(raw.strip())
    close()
    return out


def scan_journals(path):
    ents, cur = [], None
    for raw in Path(path).read_text(encoding="utf-8").splitlines():
        if raw.startswith("## "):
            cur = {"title": raw[3:].strip(), "lines": []}
            ents.append(cur)
        elif cur is not None and raw.strip() and not raw.startswith("status:"):
            cur["lines"].append(raw.strip())
    return ents


def team_texts(page):
    return [norm(t["text"]) for t in page.team]


def source_files():
    return {p.stem: scan_builds(p) for p in (CONTENT / "builds").glob("*.md")}


class Counts(unittest.TestCase):
    def test_counts(self):
        src = source_files()
        indiv = sum(1 for s in src.values() for b in s.values() if b["paras"])
        self.assertEqual(indiv, 15)
        self.assertEqual({k: sum(1 for b in v.values() if b["paras"]) for k, v in src.items()},
                         {"ian": 3, "jonah": 4, "kaylee": 4, "neve": 4})
        self.assertEqual(sum(1 for n in (2, 6) if scan_builds(CONTENT / "team" / f"build-{n}.md")[n]["paras"]), 2)
        j = {s: len(scan_journals(CONTENT / "journals" / f"{s}.md")) for s in STEMS}
        self.assertEqual(j, {"aaron": 6, "ian": 10, "jonah": 10, "kaylee": 9, "neve": 10, "noah": 6})
        self.assertEqual(sum(j.values()), 51)

    def test_counts_against_maze_source(self):
        maze = find_maze_src()
        if maze is None:
            self.skipTest("Maze clone not found")
        for sub in ("builds", "journals"):
            for f in (maze / sub).glob("*.md"):
                if f.stem != "README":
                    self.assertEqual(f.read_bytes(), (CONTENT / sub / f.name).read_bytes(), f"{sub}/{f.name} differs from the Maze")
        # team papers: independent html.parser pass over team.html
        from html.parser import HTMLParser

        class T(HTMLParser):
            def __init__(self):
                super().__init__(); self.sec, self.depth, self.p, self.out = None, 0, None, {}
            def handle_starttag(self, tag, a):
                a = dict(a)
                if tag == "section" and a.get("id", "").startswith("build-"):
                    self.sec = a["id"]; self.out[self.sec] = []
                if tag == "p" and self.sec and "data-thinkers" in a:
                    self.p = []
            def handle_endtag(self, tag):
                if tag == "p" and self.p is not None:
                    self.out[self.sec].append(norm("".join(self.p))); self.p = None
                if tag == "section":
                    self.sec = None
            def handle_data(self, d):
                if self.p is not None:
                    self.p.append(d)
        t = T(); t.feed((maze / "team.html").read_text(encoding="utf-8"))
        team = parse(ARCHIVE / "team.html")
        have = team_texts(team)
        for sec, paras in t.out.items():
            n = int(sec.split("-")[1])
            self.assertGreater(len(paras), 0)
            for p in paras:
                self.assertIn(p, have, f"team Build {n} paragraph missing from archive/team.html")


class Fidelity(unittest.TestCase):
    def test_individual_papers_everywhere(self):
        for stem, builds in source_files().items():
            member = parse(ARCHIVE / "members" / f"{stem}.html")
            mtexts = team_texts(member)
            for n, b in builds.items():
                if not b["paras"]:
                    continue
                bp = parse(ARCHIVE / "builds" / f"build-{n}.html")
                btexts = team_texts(bp)
                for label, texts in (("build page", btexts), ("member page", mtexts)):
                    for p in b["paras"] + b["h4"] + [b["meta"].get("about", ""), b["meta"].get("passage", "")]:
                        if p:
                            self.assertIn(norm(p), texts, f"{stem} build {n}: missing on {label}: {p[:50]}")
                self.assertIn(f'<article class="paper" id="{stem}">', (ARCHIVE / "builds" / f"build-{n}.html").read_text(encoding="utf-8"))
                # paragraph count inside this article equals the source's
                art = (ARCHIVE / "builds" / f"build-{n}.html").read_text(encoding="utf-8")
                chunk = art.split(f'id="{stem}">', 1)[1].split("</article>", 1)[0]
                self.assertEqual(len(re.findall(r'<p class="team-text" data-src', chunk)),
                                 len(b["paras"]), f"{stem} build {n} paragraph count")

    def test_team_papers_and_extras(self):
        team = parse(ARCHIVE / "team.html")
        texts = team_texts(team)
        for n in (2, 6):
            b = scan_builds(CONTENT / "team" / f"build-{n}.md")[n]
            for p in b["paras"] + [b["meta"]["title"], b["meta"]["pull"]]:
                self.assertIn(norm(p), texts)
            self.assertIn(f"build-{n}", team.ids)
        self.assertNotIn("build-8", team.ids)   # Build 8 is individual (builds/build-8.html, member pages)
        order = [i for i in re.findall(r'id="([^"]+)"', (ARCHIVE / "team.html").read_text(encoding="utf-8"))
                 if i in ("dream-1", "build-2", "dream-2", "build-6", "build-8")]
        self.assertEqual(order, ["dream-1", "build-2", "dream-2", "build-6"])
        g = json.loads((CONTENT / "gallery.json").read_text(encoding="utf-8"))
        html_ = (ARCHIVE / "team.html").read_text(encoding="utf-8")
        self.assertIn("images/deepdream.jpg", html_)
        self.assertIn("images/hegel-consciousness.jpg", html_)
        for gg in g:
            self.assertIn(norm(gg["note"]), texts)
            for c in gg["credits"]:
                self.assertIn(norm(c), texts)
            self.assertIn(norm(gg["plate_caption"]), texts)

    def test_journals_all_51(self):
        total = 0
        for stem in STEMS:
            page = parse(ARCHIVE / "members" / f"{stem}.html")
            texts = team_texts(page)
            ents = scan_journals(CONTENT / "journals" / f"{stem}.md")
            ids = [i for i in page.ids if i.startswith("journal-")]
            self.assertEqual(len(ids), len(ents), stem)
            total += len(ids)
            for e in ents:
                self.assertIn(norm(e["title"]), texts)
                for line in e["lines"]:
                    body = re.sub(r"^(- |> )", "", line)
                    self.assertTrue(any(norm(body) in t or t in norm(body) for t in texts), f"{stem}: {body[:50]}")
        self.assertEqual(total, 51)

    def test_member_pages_have_facts_and_illustrations(self):
        mem = {m["stem"]: m for m in json.loads((CONTENT / "members.json").read_text(encoding="utf-8"))}
        for s in STEMS:
            page = parse(ARCHIVE / "members" / f"{s}.html")
            texts = team_texts(page)
            for f in mem[s]["facts"]:
                self.assertIn(norm(f["value"]), texts)
            ill = mem[s]["illustration"]
            self.assertEqual(ill is not None, "illustration" in page.ids)
            if ill:
                self.assertIn(f"../images/{ill['src']}", page.srcs)
                for c in ill["caption"]:
                    self.assertIn(norm(c), texts)

    def test_dreams_notes_and_credits(self):
        page = parse(ARCHIVE / "dreams.html")
        texts = team_texts(page)
        for g in json.loads((CONTENT / "gallery.json").read_text(encoding="utf-8")):
            self.assertIn(norm(g["note"]), texts)
            for c in g["credits"]:
                self.assertIn(norm(c), texts)

    def test_bibliography_complete(self):
        bib = json.loads((CONTENT / "bibliography.json").read_text(encoding="utf-8"))
        texts = team_texts(parse(ARCHIVE / "cornerstone.html"))
        self.assertEqual(len(bib["entries"]), 47)
        for e in bib["entries"]:
            self.assertIn(norm(e), texts)


class NoInvention(unittest.TestCase):
    def setUp(self):
        self.matchers = ui_strings.matchers()
        self.names = set(NAMES.values())
        self.names |= {n.split()[0] for n in self.names}
        site = json.loads((CONTENT / "site.json").read_text(encoding="utf-8"))
        self.names.add(site["team_name"])   # the team's own name, from site.json (also used in <title>)

    def ok_piece(self, t):
        raw = t.strip()
        if any(m.fullmatch(raw) for m in self.matchers):   # e.g. "Conclusion (Build 6)": the stripping below would eat ")"
            return True
        t = raw.strip(":·,.;()—- ").strip()
        if not t or re.fullmatch(r"[\d\s,.#:/-]+", t) or t in self.names:
            return True
        if re.fullmatch(r"[A-Z][a-z]{2} \d{1,2}", t):
            return True
        return any(m.fullmatch(t) or m.fullmatch(t + ".") for m in self.matchers)

    def test_every_free_text_node_is_registered(self):
        bad = []
        for p in ARCHIVE.rglob("*.html"):
            pg = parse(p)
            nodes = [re.sub(r"\s+", " ", x).strip() for x in pg.free] + [pg.title.strip()]
            for t in nodes:
                if not t:
                    continue
                if self.ok_piece(t) or all(self.ok_piece(x) for x in t.split(" · ")):
                    continue
                bad.append((str(p.relative_to(ARCHIVE)), t))
        self.maxDiff = None
        self.assertEqual(bad, [], "unregistered visitor-facing text")

    def test_team_text_matches_its_source(self):
        cache = {}
        for p in ARCHIVE.rglob("*.html"):
            for t in parse(p).team:
                self.assertTrue(t["src"], f"{p.name}: team-text without data-src: {t['text'][:40]}")
                f = CONTENT / t["src"].split("#")[0]
                self.assertTrue(f.exists(), t["src"])
                if f not in cache:
                    raw = f.read_text(encoding="utf-8")
                    cache[f] = [norm(raw)] if f.suffix == ".md" else [norm(s) for s in flatten_json(json.loads(raw))]
                n = norm(t["text"])
                self.assertTrue(any(n in s for s in cache[f]), f"{p.name}: text not in {t['src']}: {n[:60]}")

    def test_unregistered_text_is_caught(self):
        pg = Page("<html><head><title>x</title></head><body><p>Welcome to our beautiful town</p></body></html>")
        self.assertFalse(self.ok_piece(pg.free[0]))


class Links(unittest.TestCase):
    def crawl(self, root):
        root = Path(root)
        pages = {p: Page(p.read_text(encoding="utf-8")) for p in root.rglob("*.html")}
        errors, edges = [], {}
        for p, pg in pages.items():
            for href in pg.links + pg.srcs:
                if re.match(r"^(https?:)?//", href):
                    errors.append(f"{p.name}: absolute URL {href}")
                    continue
                if href.startswith(("mailto:", "data:")):
                    continue
                path, frag = urldefrag(href)
                target = p if not path else (p.parent / unquote(urlparse(path).path)).resolve()
                if root.resolve() not in target.parents and target != root.resolve() and not path.endswith("index.html"):
                    errors.append(f"{p.name}: leaves archive: {href}")
                    continue
                if root.resolve() not in target.parents and target.name == "index.html":
                    # the town root (../index.html) is outside archive/ and is owned by WP1: only shape-checked
                    if target != (root.parent / "index.html").resolve():
                        errors.append(f"{p.name}: bad town link {href}")
                    continue
                if not target.exists():
                    errors.append(f"{p.name}: missing file {href}")
                    continue
                if frag and target.suffix == ".html":
                    tp = pages.get(target) or Page(target.read_text(encoding="utf-8"))
                    if frag not in tp.ids:
                        errors.append(f"{p.name}: missing anchor {href}")
                edges.setdefault(p, []).append((target, frag))
        return errors, edges, pages

    def test_all_links_and_anchors_resolve(self):
        errors, _, pages = self.crawl(ARCHIVE)
        self.assertGreater(len(pages), 14)
        self.assertEqual(errors, [])

    def test_two_clicks_every_paper_from_archive_index(self):
        errors, edges, pages = self.crawl(ARCHIVE)
        idx = ARCHIVE / "index.html"
        direct = {(t.name, f) for t, f in edges[idx]}
        src = source_files()
        for stem, builds in src.items():
            for n, b in builds.items():
                if b["paras"]:
                    self.assertIn((f"build-{n}.html", stem), direct, f"{stem} build {n} not one link from archive index")
        for n in (2, 6):
            self.assertIn(("team.html", f"build-{n}"), direct)
        self.assertIn(("build-8.html", ""), direct)
        for stem in STEMS:
            self.assertIn((f"{stem}.html", ""), {(t.name, f or "") for t, f in edges[idx]})
        # every page is reachable from the index within two clicks
        reach = {idx}
        for t, _ in edges[idx]:
            reach.add(t)
        for t in list(reach):
            for u, _ in edges.get(t, []):
                reach.add(u)
        self.assertEqual({p for p in pages} - reach, set())

    def test_broken_link_is_caught(self):
        d = temp_copy()
        run_build(d)
        f = d / "archive" / "index.html"
        f.write_text(f.read_text(encoding="utf-8").replace('href="team.html#build-2"', 'href="team.html#nope"', 1), encoding="utf-8")
        errors, _, _ = self.crawl(d / "archive")
        self.assertTrue(errors)


class Rehearsal(unittest.TestCase):
    def test_idempotent_and_committed_output_current(self):
        d = temp_copy()
        run_build(d)
        first = tree_digest(d / "archive")
        run_build(d)
        self.assertEqual(first, tree_digest(d / "archive"), "second run changed output")
        for p in (d / "archive").rglob("*"):
            if p.is_file():
                self.assertEqual(p.read_bytes(), (ARCHIVE / p.relative_to(d / "archive")).read_bytes(), f"committed archive/{p.relative_to(d / 'archive')} is stale; run tools/build_site.py")

    def test_build7_appears_in_one_step(self):
        d = temp_copy()
        f = d / "content" / "builds" / "ian.md"
        f.write_text(f.read_text(encoding="utf-8").rstrip("\n") + "\n\n## Build 7\ndue: Dec 11\nabout: Individual · rehearsal\n\nREHEARSAL-DUMMY paragraph one.\n", encoding="utf-8")
        run_build(d, "--release")
        b7 = (d / "archive" / "builds" / "build-7.html").read_text(encoding="utf-8")
        self.assertIn('id="ian"', b7)
        self.assertIn("REHEARSAL-DUMMY paragraph one.", b7)
        self.assertNotIn("coming-note", b7)
        idx = (d / "archive" / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="builds/build-7.html#ian"', idx)
        self.assertEqual(len(re.findall("Coming · due", idx)), 1)     # only Build 8 still coming
        self.assertIn("Coming · due Dec 18", (d / "archive" / "builds" / "build-8.html").read_text(encoding="utf-8"))
        self.assertIn("REHEARSAL-DUMMY", (d / "archive" / "members" / "ian.html").read_text(encoding="utf-8"))
        # the repo itself is untouched
        self.assertNotIn("REHEARSAL", (CONTENT / "builds" / "ian.md").read_text(encoding="utf-8"))
        self.assertIn("Coming · due Dec 11", (ARCHIVE / "index.html").read_text(encoding="utf-8"))

    def test_build8_individual_paper_in_one_step(self):
        """Build 8 is individual (Dec 18): pasted into the member's builds file, it opens builds/build-8.html and fills
        the last Build slot on the member page; the team page never lists it."""
        d = temp_copy()
        f = d / "content" / "builds" / "jonah.md"
        f.write_text(f.read_text(encoding="utf-8").rstrip("\n") + "\n\n## Build 8\ndue: Dec 18\nabout: Individual · rehearsal\n\nREHEARSAL-B8 paragraph.\n", encoding="utf-8")
        run_build(d, "--release")
        b8 = (d / "archive" / "builds" / "build-8.html").read_text(encoding="utf-8")
        self.assertIn('id="jonah"', b8)
        self.assertIn("REHEARSAL-B8 paragraph.", b8)
        mem = (d / "archive" / "members" / "jonah.html").read_text(encoding="utf-8")
        self.assertIn("REHEARSAL-B8 paragraph.", mem)
        builds = [i for i in re.findall(r'id="(build-\d)"', mem)]
        self.assertEqual(builds[-1], "build-8", "Build 8 is the last Build on the member page")
        self.assertNotIn("build-8", (d / "archive" / "team.html").read_text(encoding="utf-8"))
        self.assertIn('href="builds/build-8.html#jonah"', (d / "archive" / "index.html").read_text(encoding="utf-8"))

    def test_release_has_no_todo_and_draft_has(self):
        d = temp_copy()
        out = run_build(d, "--release")
        self.assertIn("TODO report", out)
        for p in (d / "archive").rglob("*.html"):
            self.assertNotIn("TODO", p.read_text(encoding="utf-8"), p.name)
        run_build(d)  # draft
        self.assertIn("TODO (team):", (d / "archive" / "members" / "noah.html").read_text(encoding="utf-8"))
        s = d / "content" / "site.json"
        site = json.loads(s.read_text(encoding="utf-8"))
        site["team_intro"] = None
        s.write_text(json.dumps(site, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        run_build(d)  # draft, team intro removed: the index shows its TODO box again
        self.assertIn("TODO (team):", (d / "archive" / "index.html").read_text(encoding="utf-8"))

    def test_status_derived_from_text_only(self):
        d = temp_copy()
        for f in (d / "content" / "builds").glob("*.md"):
            f.write_text("# x\n", encoding="utf-8")
        (d / "content" / "quotes.json").write_text("[]\n", encoding="utf-8")   # their source text is gone
        run_build(d)
        idx = (d / "archive" / "index.html").read_text(encoding="utf-8")
        self.assertEqual(len(re.findall("Coming · due", idx)), 6)   # Builds 1, 3, 4, 5, 7 and 8 coming; team 2 and 6 stay open
