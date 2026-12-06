#!/usr/bin/env python3
"""One-shot, re-runnable import of the Maze site's team-written text into content/.

    python3 tools/import_maze.py [--src ../site]

Copies builds/*.md and journals/*.md byte for byte, pulls team Builds 2 and 6, member facts and
illustrations, the Dreams notes and the Cornerstone bibliography out of the Maze pages, and writes
content/redirects.json (old URL -> new URL, path and fragment). Nothing is invented: any text that
is a placeholder in the Maze (a '[...]' slot) is imported as null and becomes a TODO in --draft.
Prints a summary of what changed against the previous content/.
"""

import argparse
import html
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib_parse import parse_builds, parse_journals, paper_posted  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"

# stem -> (full name, host role). Alphabetical by stem; the host role is the team's own wording.
MEMBERS = [
    ("aaron", "Aaron Mendoza", "Elsie"),
    ("ian", "Ian Schwartz", "Ford"),
    ("jonah", "Jonah Herman", "Arnold"),
    ("kaylee", "Kaylee Schmid", "Charlotte"),
    ("neve", "Neve Healy", "Bernard"),
    ("noah", "Noah Lowenthal", "The Man in Black"),
]
# Due dates and kinds as the Maze's rings.js lists them (Builds 7 and 8 are not in the Maze's builds files).
BUILD_TABLE = [
    (1, "individual", "Sep 11", None), (2, "team", "Sep 25", None), (3, "individual", "Oct 9", None),
    (4, "individual", "Oct 23", None), (5, "individual", "Nov 6", None), (6, "team", "Nov 20", None),
    (7, "individual", "Dec 11", None), (8, "individual", "Dec 18", "The center"),
]
TEAM_ABOUT = {2: "Team · Hegel and Fanon on recognition", 6: "Team conclusion"}
IMAGES_USED = None  # copy every image


def find_src(arg):
    cands = [Path(arg)] if arg else []
    here = ROOT
    cands += [p / "site" for p in [here, *here.parents]]
    for c in cands:
        if (c / "builds").is_dir() and (c / "team.html").exists():
            return c.resolve()
    sys.exit("Cannot find the Maze site clone; pass --src PATH.")


def text(h):
    """HTML fragment -> plain text with <em>/<i> kept as *italic*."""
    h = re.sub(r"<(em|i)>(.*?)</\1>", r"*\2*", h, flags=re.S)
    h = re.sub(r"<br\s*/?>", " ", h)
    h = re.sub(r"<[^>]+>", "", h)
    return re.sub(r"\s+", " ", html.unescape(h)).strip()


def team_build(page, n):
    m = re.search(r'<section[^>]*id="build-%d".*?</section>' % n, page, re.S)
    if not m or 'class="slot"' in m.group(0):
        return None
    sec = m.group(0)
    title = text(re.search(r"<h2[^>]*>(.*?)</h2>", sec, re.S).group(1))
    pull = re.search(r'<blockquote class="pull">(.*?)</blockquote>', sec, re.S)
    paras = [text(x) for x in re.findall(r'<p data-thinkers="[^"]*">(.*?)</p>', sec, re.S)]
    due = dict((b[0], b[2]) for b in BUILD_TABLE)[n]
    out = [f"# Team Logan", "", f"## Build {n}", f"due: {due}", f"about: {TEAM_ABOUT[n]}", f"title: {title}"]
    if pull:
        out.append(f"pull: {text(pull.group(1))}")
    out.append("")
    for p in paras:
        out += [p, ""]
    return "\n".join(out)


def member(src, stem, name, host):
    page = (src / f"{stem}.html").read_text(encoding="utf-8")
    head = re.search(r'<section class="path-head">.*?</section>', page, re.S).group(0)
    intro = re.search(r'<p class="path-intro">(.*?)</p>', head, re.S)
    facts = [(text(a), text(b)) for a, b in re.findall(r"<dt>(.*?)</dt><dd>(.*?)</dd>", head, re.S)]
    ill = None
    m = re.search(r'<section class="illustration".*?</section>', page, re.S)
    if m:
        s = m.group(0)
        paras = re.findall(r"<figcaption>(.*?)</figcaption>", s, re.S)[0]
        ps = re.findall(r'<p(?: class="(illus-credit)")?>(.*?)</p>', paras, re.S)
        ill = {
            "eyebrow": text(re.search(r'<p class="eyebrow">(.*?)</p>', s, re.S).group(1)),
            "title": text(re.search(r"<h2[^>]*>(.*?)</h2>", s, re.S).group(1)),
            "src": re.search(r'<img src="images/([^"]+)"', s).group(1),
            "width": int(re.search(r'width="(\d+)"', s).group(1)),
            "height": int(re.search(r'height="(\d+)"', s).group(1)),
            "alt": html.unescape(re.search(r'alt="([^"]*)"', s, re.S).group(1)),
            "caption": [text(t) for c, t in ps if not c],
            "credit": next((text(t) for c, t in ps if c), None),
        }
    return {
        "stem": stem, "name": name, "host": host,
        "facts": [{"label": a, "value": b} for a, b in facts],
        "intro": None,                       # TODO (team): see intro_old, held back for the team to rewrite
        "intro_old": text(intro.group(1)) if intro else None,
        "illustration": ill,
    }


def gallery(src):
    page = (src / "dreams.html").read_text(encoding="utf-8")
    d1 = re.search(r'<section class="dream dream-1".*?</section>', page, re.S).group(0)
    d2 = re.search(r'<section class="dream dream-2".*?</section>', page, re.S).group(0)
    notes = [text(x) for x in re.findall(r'<p class="dream-note">(.*?)</p>', page, re.S)]
    alts = re.findall(r'<img[^>]*?src="images/([^"]+)"[^>]*?alt="([^"]*)"', page, re.S)
    alt = {a: html.unescape(b) for a, b in alts}
    credits = [text(x) for x in re.findall(r"<p>(.*?)</p>", re.search(r'<figcaption class="credits">(.*?)</figcaption>', d1, re.S).group(1), re.S)]
    idx = src / "index.html"
    ipage = idx.read_text(encoding="utf-8")
    plate1 = re.search(r'<figure class="plate">.*?alt="([^"]*)".*?<figcaption>(.*?)</figcaption>', ipage, re.S)
    plate2 = re.search(r'<figure class="plate plate-dark">.*?alt="([^"]*)".*?<figcaption>(.*?)</figcaption>', ipage, re.S)
    return [
        {"id": "dream-1", "label": text(re.search(r'<p class="eyebrow">(.*?)</p>', d1).group(1)),
         "title": text(re.search(r"<h2[^>]*>(.*?)</h2>", d1).group(1)),
         "plate_caption": text(plate1.group(2)), "plate_alt": html.unescape(plate1.group(1)),
         "images": [
             {"role": "before", "src": "creation-base.jpg", "alt": alt["creation-base.jpg"], "width": 1150, "height": 522},
             {"role": "after", "src": "deepdream.jpg", "alt": alt["deepdream.jpg"], "width": 1150, "height": 521},
             {"role": "style", "src": "style-neurons.jpg", "alt": alt["style-neurons.jpg"],
              "caption": text(re.search(r'<figure class="style-fig">.*?<figcaption>(.*?)</figcaption>', d1, re.S).group(1))}],
         "note": notes[0], "credits": credits, "source": "dreams.html"},
        {"id": "dream-2", "label": text(re.search(r'<p class="eyebrow">(.*?)</p>', d2).group(1)),
         "title": text(re.search(r"<h2[^>]*>(.*?)</h2>", d2).group(1)),
         "plate_caption": text(plate2.group(2)), "plate_alt": html.unescape(plate2.group(1)),
         "images": [{"role": "main", "src": "hegel-consciousness.jpg", "alt": alt["hegel-consciousness.jpg"], "width": 260, "height": 604}],
         "note": notes[1], "credits": [], "source": "dreams.html"},
    ]


def bibliography(src):
    page = (src / "cornerstone.html").read_text(encoding="utf-8")
    ul = re.search(r'<ul class="bib-list" id="bib-list">(.*?)</ul>', page, re.S).group(1)
    entries = [text(x) for x in re.findall(r"<li>(.*?)</li>", ul, re.S)]
    js = (src / "cornerstone.js").read_text(encoding="utf-8")
    cut = js.index("(function () {")  # drop the IIFE; keep the data
    prog = js[:cut] + "\nconsole.log(JSON.stringify({UNITS, EXTRA, BIB_KEYS}));"
    out = subprocess.run(["node", "-e", prog], capture_output=True, text=True, check=True).stdout
    d = json.loads(out)
    return {"entries": entries, "units": d["UNITS"], "extra": d["EXTRA"], "bib_keys": d["BIB_KEYS"]}


def redirects(src, members, bib):
    """Old URL (path + fragment) -> new URL, relative to the site root. One entry per old page and anchor."""
    r = {}
    r["team.html"] = "archive/team.html"
    for n in (2, 6):
        r[f"team.html#build-{n}"] = f"archive/team.html#build-{n}"
    r["dreams.html"] = "archive/dreams.html"
    for i in (1, 2, 3):
        r[f"dreams.html#dream-{i}"] = "archive/dreams.html" + ("" if i == 3 else f"#dream-{i}")
    r["cornerstone.html"] = "archive/cornerstone.html"
    r["cornerstone.html#bib"] = "archive/cornerstone.html#bib"
    r["cornerstone.html#map-sec"] = "archive/cornerstone.html#units"
    for u in bib["units"] + [bib["extra"]]:
        r[f"cornerstone.html#unit-{u['id']}"] = f"archive/cornerstone.html#unit-{u['id']}"
    for m in members:
        s = m["stem"]
        r[f"{s}.html"] = f"archive/members/{s}.html"
        for n in range(1, 9):
            tgt = "archive/team.html" if n in (2, 6) else f"archive/members/{s}.html"
            r[f"{s}.html#build-{n}"] = f"{tgt}#build-{n}"
    # the Maze home page: its root URL becomes the new landing page; only its anchors map into the archive
    r["index.html#paths"] = "archive/index.html#members"
    r["index.html#maze"] = "archive/index.html#papers"
    return [{"from": k, "to": v} for k, v in r.items()]


def dump(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src")
    src = find_src(ap.parse_args().src)
    before = {p: p.read_bytes() for p in CONTENT.rglob("*") if p.is_file()}
    for sub in ("builds", "journals"):
        (CONTENT / sub).mkdir(parents=True, exist_ok=True)
        for f in sorted((src / sub).glob("*.md")):
            if f.stem != "README":
                shutil.copyfile(f, CONTENT / sub / f.name)
    page = (src / "team.html").read_text(encoding="utf-8")
    (CONTENT / "team").mkdir(exist_ok=True)
    for n in (2, 6):
        md = team_build(page, n)
        if md is None:
            sys.exit(f"team Build {n} not found in team.html")
        (CONTENT / "team" / f"build-{n}.md").write_text(md, encoding="utf-8")
    # Build 8 is individual (Dec 18): each member pastes it into content/builds/<stem>.md; no team file
    members = [member(src, s, n, h) for s, n, h in MEMBERS]
    dump(CONTENT / "members.json", members)
    dump(CONTENT / "site.json", {
        "team_name": "Team Logan", "course_line": "HP 241: Philosophy of Mind through Westworld · Fall 2026",
        "team_intro": None,   # set by hand in content/site.json (the Maze intro, its ring sentence adapted to the town)
        "builds": [{"n": n, "kind": k, "due": d, **({"label": l} if l else {})} for n, k, d, l in BUILD_TABLE]})
    dump(CONTENT / "gallery.json", gallery(src))
    bib = bibliography(src)
    dump(CONTENT / "bibliography.json", bib)
    dump(CONTENT / "redirects.json", redirects(src, members, bib))
    (CONTENT / "images").mkdir(exist_ok=True)
    for f in sorted((src / "images").iterdir()):
        if f.suffix.lower() in (".jpg", ".png", ".jpeg", ".webp", ".svg"):
            shutil.copyfile(f, CONTENT / "images" / f.name)
    after = {p: p.read_bytes() for p in CONTENT.rglob("*") if p.is_file()}
    new = [p for p in after if p not in before]
    chg = [p for p in after if p in before and before[p] != after[p]]
    print(f"imported from {src}: {len(new)} new, {len(chg)} changed, {len(after) - len(new) - len(chg)} unchanged")
    for p in new + chg:
        print(("  new     " if p in new else "  changed ") + str(p.relative_to(ROOT)))
    papers = sum(1 for f in (CONTENT / "builds").glob("*.md") for b in parse_builds(f.read_text(encoding="utf-8")) if paper_posted(b))
    journals = sum(len(parse_journals(f.read_text(encoding="utf-8"))) for f in (CONTENT / "journals").glob("*.md"))
    print(f"counts: {papers} individual papers, 2 team papers, {journals} journal entries")


if __name__ == "__main__":
    main()
