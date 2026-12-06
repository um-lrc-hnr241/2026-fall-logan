#!/usr/bin/env python3
"""Verifier's own, independent inventory of the Maze source (master 3.3).

Deliberately does NOT import anything from tools/ (the builder's parser). Stdlib only.

Source: site-preview/ (builds/*.md, journals/*.md, team.html, index.html, dreams.html, member pages).
Output: tests/baseline/inventory.json  (blocks with normalized text + sha256).

  python3 -P tests/inventory.py            # print counts, exit 1 unless 15 / 2 / 51
  python3 -P tests/inventory.py --write    # also (re)write tests/baseline/inventory.json

Also exports the HTML block extractor used by T19 (page_blocks) so the archive is read by the
same independent code.
"""
import hashlib
import json
import os
import re
import sys
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
BASELINE = HERE / "baseline" / "inventory.json"

MEMBERS = {"aaron": "Aaron", "ian": "Ian", "jonah": "Jonah", "kaylee": "Kaylee", "neve": "Neve", "noah": "Noah"}
EXPECT = {"individual_papers": 15, "team_papers": 2, "journal_entries": 51}
EXPECT_PER_MEMBER_PAPERS = {"ian": 3, "jonah": 4, "kaylee": 4, "neve": 4}
EXPECT_PER_MEMBER_JOURNAL = {"aaron": 6, "ian": 10, "jonah": 10, "kaylee": 9, "neve": 10, "noah": 6}


def norm(s):
    """Normalized text: NFC, nbsp -> space, whitespace collapsed. Quotes/dashes are NOT folded (verbatim)."""
    s = unicodedata.normalize("NFC", s).replace(" ", " ")
    return re.sub(r"\s+", " ", s).strip()


def md_plain(s):
    """Markdown inline markers removed (*italic*, **bold**), then normalized."""
    s = re.sub(r"\*\*(.+?)\*\*", r"\1", s)
    s = re.sub(r"\*(.+?)\*", r"\1", s)
    return norm(s)


def h(s):
    return hashlib.sha256(s.encode("utf-8")).hexdigest()[:16]


def find_source():
    env = os.environ.get("LOGAN_SRC")
    if env:
        return Path(env)
    for base in [ROOT] + list(ROOT.parents):
        cand = base / "site-preview"
        if cand.is_dir():
            return cand
    raise SystemExit("inventory: cannot find site-preview/ (set LOGAN_SRC)")


# --------------------------------------------------------------------------- markdown

META_KEYS = ("due", "about", "passage-label", "passage", "title", "pull")


def parse_md_sections(text, level):
    """Split into [(heading, [lines])] at '## ' headings. Ignores the '# Name' line."""
    secs, cur = [], None
    for line in text.splitlines():
        if line.startswith("## "):
            cur = (line[3:].strip(), [])
            secs.append(cur)
        elif cur is not None:
            cur[1].append(line)
    return secs


def md_blocks(lines, meta_ok=True, status_ok=False):
    """Lines of one section -> ordered blocks [{type,text}]."""
    out, para = [], []

    def flush():
        if para:
            out.append({"type": "p", "text": md_plain(" ".join(para))})
            para.clear()

    first = True
    for raw in lines:
        line = raw.rstrip()
        if not line.strip():
            flush()
            continue
        m = re.match(r"^([a-z-]+):\s*(.*)$", line)
        if m and not para and meta_ok and m.group(1) in META_KEYS:
            out.append({"type": "meta:" + m.group(1), "text": md_plain(m.group(2))})
            continue
        if m and not para and status_ok and m.group(1) == "status" and first:
            out.append({"type": "status", "text": md_plain(m.group(2))})
            first = False
            continue
        first = False
        if line.startswith("### "):
            flush()
            out.append({"type": "subhead", "text": md_plain(line[4:])})
        elif re.match(r"^- ", line):
            flush()
            out.append({"type": "li", "text": md_plain(line[2:])})
        elif line.startswith("> "):
            flush()
            out.append({"type": "quote", "text": md_plain(line[2:])})
        else:
            para.append(line.strip())
    flush()
    for b in out:
        b["hash"] = h(b["text"])
    return out


# --------------------------------------------------------------------------- html

BLOCK_TAGS = {"p", "li", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "figcaption", "dt", "dd", "td", "th", "span", "a", "em", "strong", "div", "section", "article", "figure", "summary"}
# containers whose full text is rarely a "block" we compare; we still record them cheaply but only for ids
VOID = {"img", "br", "meta", "link", "hr", "input", "source", "area", "base", "col", "embed", "param", "track", "wbr"}
SKIP = {"script", "style", "noscript", "template"}


class Page(HTMLParser):
    """Flat, ordered list of elements: self.els = [{i,tag,id,cls,text,href}], plus ids->(first,last) span,
    imgs, anchors. Element text = all descendant text, normalized, skipping script/style/noscript."""

    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.els, self.stack, self.ids, self.imgs, self.anchors = [], [], {}, [], []
        self.skip = 0
        self.feed(text)
        self.close()
        for e in self.els:
            e["text"] = norm("".join(e.pop("_buf")))

    def handle_starttag(self, tag, attrs):
        a = {k: (v if v is not None else "") for k, v in attrs}
        if tag in SKIP:
            self.skip += 1
            return
        if tag == "img":
            self.imgs.append({"src": a.get("src", ""), "alt": a.get("alt", ""), "scope": [e["i"] for e in self.stack]})
        if tag in VOID:
            return
        el = {"i": len(self.els), "tag": tag, "id": a.get("id"), "cls": a.get("class", ""), "href": a.get("href"),
              "attrs": a, "_buf": [], "end": None, "depth": len(self.stack)}
        self.els.append(el)
        if el["id"] and el["id"] not in self.ids:
            self.ids[el["id"]] = el["i"]
        if tag == "a" and a.get("href") is not None:
            self.anchors.append(el)
        self.stack.append(el)

    def handle_endtag(self, tag):
        if tag in SKIP:
            self.skip = max(0, self.skip - 1)
            return
        for k in range(len(self.stack) - 1, -1, -1):
            if self.stack[k]["tag"] == tag:
                for e in self.stack[k:]:
                    e["end"] = len(self.els)
                del self.stack[k:]
                return

    def handle_data(self, data):
        if self.skip:
            return
        for e in self.stack:
            e["_buf"].append(data)

    def close(self):
        super().close()
        for e in self.stack:
            e["end"] = len(self.els)
        for e in self.els:
            if e["end"] is None:
                e["end"] = len(self.els)

    def scope(self, el_id):
        """Elements strictly inside the element with this id (including itself), or None if absent."""
        i = self.ids.get(el_id)
        if i is None:
            return None
        return self.els[i:self.els[i]["end"]]


def page_blocks(text):
    return Page(text)


# --------------------------------------------------------------------------- inventory

def team_blocks(page, sec_id):
    sc = page.scope(sec_id)
    if sc is None:
        return None
    blocks, n = [], 0
    for e in sc:
        if e["tag"] == "h2":
            blocks.append({"type": "title", "text": e["text"]})
        elif e["tag"] == "blockquote":
            blocks.append({"type": "pull", "text": e["text"]})
        elif e["tag"] == "p":
            if "eyebrow" in e["cls"]:
                blocks.append({"type": "eyebrow", "text": e["text"]})
            elif "more-row" in e["cls"]:
                a = [x for x in sc if x["tag"] == "a" and x["i"] > e["i"] and x["i"] < e["end"]]
                blocks.append({"type": "link", "text": e["text"], "href": a[0]["href"] if a else None})
            else:
                blocks.append({"type": "p", "text": e["text"]})
    for b in blocks:
        b["hash"] = h(b["text"])
    return blocks


def figure_info(page):
    out = []
    for e in page.els:
        if e["tag"] == "figure":
            sc = page.els[e["i"]:e["end"]]
            imgs = [im for im in page.imgs if e["i"] in im["scope"]]
            caps = [x["text"] for x in sc if x["tag"] == "p" and x["text"]]
            out.append({"imgs": [{"src": im["src"], "alt": norm(im["alt"])} for im in imgs], "captions": caps})
    return out


def build_inventory(src=None):
    src = Path(src) if src else find_source()
    inv = {"source": str(src), "papers": [], "team": [], "journals": [], "images": [], "figures": []}
    # individual papers
    for md in sorted((src / "builds").glob("*.md")):
        stem = md.stem
        if stem not in MEMBERS:
            continue  # README.md etc.
        text = md.read_text(encoding="utf-8")
        for title, lines in parse_md_sections(text, 2):
            m = re.match(r"^Build (\d+)$", title)
            if not m:
                continue
            blocks = md_blocks(lines)
            if not any(b["type"] == "p" for b in blocks):
                continue
            inv["papers"].append({"id": f"{stem}-build-{m.group(1)}", "stem": stem, "build": int(m.group(1)),
                                  "source": f"builds/{stem}.md#build-{m.group(1)}", "blocks": blocks})
    # journals
    for md in sorted((src / "journals").glob("*.md")):
        stem = md.stem
        if stem not in MEMBERS:
            continue
        text = md.read_text(encoding="utf-8")
        for title, lines in parse_md_sections(text, 2):
            blocks = md_blocks(lines, meta_ok=False, status_ok=True)
            inv["journals"].append({"id": f"{stem}-journal-{len(inv['journals'])}", "stem": stem, "title": md_plain(title),
                                    "source": f"journals/{stem}.md", "blocks": blocks})
    # team papers (from team.html)
    tp = Page((src / "team.html").read_text(encoding="utf-8"))
    for n in (2, 6):
        b = team_blocks(tp, f"build-{n}")
        if b:
            inv["team"].append({"id": f"team-build-{n}", "build": n, "source": f"team.html#build-{n}", "blocks": b})
    # figures/images from the pages that carry them
    for name in ("index.html", "dreams.html", "jonah.html", "kaylee.html", "neve.html", "team.html"):
        f = src / name
        if not f.exists():
            continue
        pg = Page(f.read_text(encoding="utf-8"))
        for im in pg.imgs:
            inv["images"].append({"page": name, "src": im["src"], "alt": norm(im["alt"]), "base": os.path.basename(im["src"])})
        for fig in figure_info(pg):
            inv["figures"].append({"page": name, **fig})
    inv["counts"] = {
        "individual_papers": len(inv["papers"]),
        "team_papers": len(inv["team"]),
        "journal_entries": len(inv["journals"]),
        "papers_per_member": {s: sum(1 for p in inv["papers"] if p["stem"] == s) for s in MEMBERS},
        "journals_per_member": {s: sum(1 for j in inv["journals"] if j["stem"] == s) for s in MEMBERS},
        "blocks": sum(len(p["blocks"]) for p in inv["papers"]) + sum(len(t["blocks"]) for t in inv["team"]) + sum(len(j["blocks"]) for j in inv["journals"]),
    }
    return inv


def check_counts(inv):
    """List of problems (empty = counts are the expected 15 / 2 / 51 and per-member counts agree)."""
    c, bad = inv["counts"], []
    for k, v in EXPECT.items():
        if c[k] != v:
            bad.append(f"{k}: found {c[k]}, expected {v}")
    for s, v in EXPECT_PER_MEMBER_PAPERS.items():
        if c["papers_per_member"].get(s) != v:
            bad.append(f"papers {s}: found {c['papers_per_member'].get(s)}, expected {v}")
    for s, v in EXPECT_PER_MEMBER_JOURNAL.items():
        if c["journals_per_member"].get(s) != v:
            bad.append(f"journals {s}: found {c['journals_per_member'].get(s)}, expected {v}")
    return bad


def load_baseline():
    return json.loads(BASELINE.read_text(encoding="utf-8"))


def main(argv):
    inv = build_inventory()
    bad = check_counts(inv)
    print(json.dumps(inv["counts"], indent=1))
    if "--write" in argv:
        BASELINE.parent.mkdir(parents=True, exist_ok=True)
        inv["source"] = "site-preview (Dec 4 2026)"
        BASELINE.write_text(json.dumps(inv, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print("wrote", BASELINE)
    for b in bad:
        print("COUNT MISMATCH:", b)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
