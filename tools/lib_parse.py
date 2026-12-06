"""Parsers shared by the importer, the generator and the tests.

Formats are the same as the Maze site's (builds/README.md, journals/README.md):
  builds   '## Build N' then due:/about:/passage-label:/passage: lines, blank-line paragraphs, '### ' subheads.
  team     same, plus title: and pull: lines.
  journals '## Title', optional 'status:', paragraphs, '- ' lists, '> ' quotes.
"""

import html
import re
from pathlib import Path

INDIVIDUAL = [1, 3, 4, 5, 7, 8]   # Build 8 (Dec 18) is individual: it goes at the end of each member page
TEAM = [2, 6]                      # team introduction (2) and conclusion (6)
ALL_BUILDS = sorted(INDIVIDUAL + TEAM)
META_KEYS = ("due", "about", "passage-label", "passage", "title", "pull")


def inline(text):
    """Escape HTML, then allow **bold** and *italic* (one function for builds and journals)."""
    text = html.escape(text, quote=False)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    return re.sub(r"\*(.+?)\*", r"<em>\1</em>", text)


def plain(text):
    """Source text with the inline markers removed (what a reader sees, as text)."""
    return re.sub(r"\*+", "", text)


def norm(text):
    """Normalise for comparison: markers gone, curly quotes straight, whitespace collapsed."""
    text = plain(html.unescape(text))
    for a, b in (("‘", "'"), ("’", "'"), ("“", '"'), ("”", '"'), (" ", " ")):
        text = text.replace(a, b)
    return re.sub(r"\s+", " ", text).strip()


def slug(text):
    text = text.lower().replace("&", "and")
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def parse_builds(text):
    """-> [{n, meta{}, blocks[(kind, text)]}] in file order."""
    builds, cur = [], None
    for raw in text.splitlines():
        line = raw.rstrip()
        if line.startswith("# ") or line.startswith("<!--"):
            continue
        m = re.match(r"## Build (\d+)\s*$", line)
        if m:
            cur = {"n": int(m.group(1)), "meta": {}, "blocks": [], "para": []}
            builds.append(cur)
            continue
        if cur is None:
            continue
        mm = re.match(r"(%s):\s*(.*)$" % "|".join(META_KEYS), line)
        if mm and not cur["blocks"] and not cur["para"]:
            cur["meta"][mm.group(1)] = mm.group(2).strip()
            continue
        if not line.strip():
            if cur["para"]:
                cur["blocks"].append(("p", " ".join(cur["para"])))
                cur["para"] = []
            continue
        if line.startswith("### "):
            if cur["para"]:
                cur["blocks"].append(("p", " ".join(cur["para"])))
                cur["para"] = []
            cur["blocks"].append(("h4", line[4:].strip()))
            continue
        cur["para"].append(line.strip())
    for b in builds:
        if b["para"]:
            b["blocks"].append(("p", " ".join(b["para"])))
        del b["para"]
    return builds


def paper_posted(b):
    """A paper counts as posted when it has at least one paragraph of text."""
    return bool(b) and any(k == "p" and t.strip() for k, t in b["blocks"])


def parse_journals(source):
    """-> [{title, status, blocks[(kind, payload)]}]; kind p | ul (list of str) | quote."""
    entries, entry, para, lst, quote = [], None, [], [], []

    def flush():
        nonlocal para, lst, quote
        if entry is not None:
            if para:
                entry["blocks"].append(("p", " ".join(para)))
            if lst:
                entry["blocks"].append(("ul", lst))
            if quote:
                entry["blocks"].append(("quote", " ".join(quote)))
        para, lst, quote = [], [], []

    for raw in source.splitlines():
        line = raw.strip()
        if line.startswith("<!--") or line.startswith("# "):
            continue
        if line.startswith("## "):
            flush()
            entry = {"title": line[3:].strip(), "status": "", "blocks": []}
            entries.append(entry)
        elif entry is None:
            continue
        elif line.lower().startswith("status:") and not entry["blocks"] and not para:
            entry["status"] = line.split(":", 1)[1].strip()
        elif not line:
            flush()
        elif line.startswith("- "):
            if para or quote:
                flush()
            lst.append(line[2:].strip())
        elif line.startswith("> "):
            if para or lst:
                flush()
            quote.append(line[2:].strip())
        else:
            if lst or quote:
                flush()
            para.append(line)
    flush()
    return entries


def read(path):
    return Path(path).read_text(encoding="utf-8")
