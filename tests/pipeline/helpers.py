"""Shared helpers for the pipeline tests (stdlib only)."""

import html
import json
import re
import shutil
import subprocess
import sys
import tempfile
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from lib_parse import norm  # noqa: E402

VOID = {"img", "br", "meta", "link", "hr", "input", "source"}


class Page(HTMLParser):
    """Collects ids, hrefs/srcs, text nodes outside .team-text, and every .team-text element."""

    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.ids, self.links, self.srcs = set(), [], []
        self.free, self.team, self.title = [], [], ""
        self.stack, self._tt, self._buf, self.body_attrs = [], None, [], {}
        self.tags = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags.append((tag, a))
        if tag == "body":
            self.body_attrs = a
        if "id" in a:
            self.ids.add(a["id"])
        if tag == "a" and "href" in a:
            self.links.append(a["href"])
        if tag == "link" and "href" in a:
            self.links.append(a["href"])
        for k in ("src",):
            if k in a:
                self.srcs.append(a[k])
        if tag in VOID:
            return
        cls = (a.get("class") or "").split()
        self.stack.append(tag)
        if "team-text" in cls and self._tt is None:
            self._tt = {"src": a.get("data-src"), "tag": tag, "depth": len(self.stack), "text": []}

    def handle_endtag(self, tag):
        if tag in VOID or not self.stack:
            return
        if self._tt and len(self.stack) == self._tt["depth"]:
            t = self._tt
            t["text"] = "".join(t["text"])
            self.team.append(t)
            self._tt = None
        self.stack.pop()

    def handle_data(self, data):
        if "title" in self.stack:
            self.title += data
            return
        if "script" in self.stack or "style" in self.stack:
            return
        if self._tt is not None:
            self._tt["text"].append(data)
        elif data.strip():
            self.free.append(data)


def parse(path):
    return Page(Path(path).read_text(encoding="utf-8"))


def find_maze_src():
    for p in [ROOT, *ROOT.parents]:
        if (p / "site" / "team.html").exists():
            return p / "site"
    return None


def flatten_json(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, dict):
        for v in x.values():
            yield from flatten_json(v)
    elif isinstance(x, list):
        for v in x:
            yield from flatten_json(v)


def temp_copy():
    """A throwaway copy of the repo parts the generator needs (tools, content, hand-edited archive files)."""
    d = Path(tempfile.mkdtemp(prefix="wp2-"))
    shutil.copytree(ROOT / "tools", d / "tools", ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copytree(ROOT / "content", d / "content")
    shutil.copytree(ROOT / "data", d / "data")
    (d / "archive").mkdir()
    for f in ("archive.css", "archive.js"):
        shutil.copyfile(ROOT / "archive" / f, d / "archive" / f)
    return d


def run_build(d, *flags):
    r = subprocess.run([sys.executable, str(Path(d) / "tools" / "build_site.py"), *flags], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stdout + r.stderr)
    return r.stdout


def tree_digest(d):
    import hashlib
    h = hashlib.sha256()
    for p in sorted(Path(d).rglob("*")):
        if p.is_file():
            h.update(str(p.relative_to(d)).encode())
            h.update(p.read_bytes())
    return h.hexdigest()
