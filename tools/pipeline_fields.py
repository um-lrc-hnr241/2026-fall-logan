"""Writes the pipeline-owned fields of data/town.json and archive/manifest.json (WP3).

Owned fields per place (master conv. 5-7), matched by place id:
  status    open | coming   derived only from parsed text (conv. 6)
  members   individual Builds: authors with a posted paper, or every member when none is posted yet;
            team Builds: ["team"]; hosts: [stem]
  href      relative to the site root, no leading slash (conv. 1, 7)
  papers    [{member, build, href, title}]   (Build places)
  missing   member stems with no paper (Build places; [] for team Builds)
Every other key of a place, and every other top-level key, is preserved. A second run changes nothing:
the file is only rewritten when the parsed result differs, and the dump format matches WP1's
(indent 1, UTF-8, trailing newline).
"""

import hashlib
import json
from pathlib import Path

from lib_parse import INDIVIDUAL, TEAM, norm, read

BUILD_PAGE = "archive/builds/build-{n}.html"
TEAM_PAGE = "archive/team.html#build-{n}"
OWNED = ("status", "members", "href", "papers", "missing")


def build_href(n):
    return TEAM_PAGE.format(n=n) if n in TEAM else BUILD_PAGE.format(n=n)


def member_href(stem):
    return f"archive/members/{stem}.html"


def first_paragraph(b):
    return next((t for k, t in b["blocks"] if k == "p" and t.strip()), "")


def first_hash(b):
    """sha256 (hex) of the normalized first paragraph of a paper."""
    return hashlib.sha256(norm(first_paragraph(b)).encode("utf-8")).hexdigest()


def _status_open(flag):
    return "open" if flag else "coming"


def compute(m):
    """-> {place_id: {owned field: value}} for every place the pipeline knows."""
    stems = [x["stem"] for x in m.members]
    out = {"gate": {"status": "open", "href": "archive/index.html"}}
    for n in sorted(INDIVIDUAL + TEAM):
        pid, href = f"build-{n}", build_href(n)
        if n in TEAM:
            b = m.team.get(n)
            papers = [{"member": "team", "build": n, "href": href, "title": b["meta"].get("title") or None}] if b else []
            out[pid] = {"status": _status_open(b), "members": ["team"], "href": href, "papers": papers, "missing": []}
        else:
            have = m.papers.get(n, {})
            papers = [{"member": s, "build": n, "href": f"{href}#{s}", "title": have[s]["meta"].get("title") or None}
                      for s in stems if s in have]
            out[pid] = {"status": _status_open(papers), "members": [p["member"] for p in papers] or list(stems),
                        "href": href, "papers": papers, "missing": [s for s in stems if s not in have]}
    out["dreams"] = {"status": _status_open(m.gallery), "href": "archive/dreams.html"}
    out["cornerstone"] = {"status": _status_open(m.bib.get("entries")), "href": "archive/cornerstone.html"}
    for s in stems:
        has = bool(m.journals.get(s)) or any(s in m.papers.get(n, {}) for n in INDIVIDUAL)
        out[f"host-{s}"] = {"status": _status_open(has), "members": [s], "href": member_href(s)}
    return out


def apply_fields(town, fields):
    """Mutate `town` (parsed dict): set the owned fields on matching places. Unknown places are an error."""
    by_id = {p["id"]: p for p in town["places"]}
    absent = sorted(set(fields) - set(by_id))
    if absent:
        raise ValueError("data/town.json has no place for: " + ", ".join(absent))
    for pid, f in fields.items():
        place = by_id[pid]
        for k in OWNED:
            if k in f:
                place[k] = f[k]
    return town


def dump(obj):
    return json.dumps(obj, indent=1, ensure_ascii=False) + "\n"


def write_town(m, root=None):
    """Write the owned fields into <root>/data/town.json. Returns 'absent', 'unchanged' or 'updated'."""
    root = Path(root or m.root)
    path = root / "data" / "town.json"
    if not path.exists():
        return "absent"
    old = json.loads(read(path))
    new = apply_fields(json.loads(read(path)), compute(m))
    if new == old:
        return "unchanged"
    path.write_text(dump(new), encoding="utf-8")
    return "updated"


def manifest(m):
    """One entry per posted paper (15 individual + team papers), in Build then member order."""
    rows = []
    for n in sorted(INDIVIDUAL + TEAM):
        if n in TEAM:
            b = m.team.get(n)
            if b:
                rows.append(_row(f"build-{n}", n, "team", b, build_href(n), f"team/build-{n}.md#build-{n}"))
        else:
            for x in m.members:
                s = x["stem"]
                b = m.papers.get(n, {}).get(s)
                if b:
                    rows.append(_row(f"build-{n}-{s}", n, s, b, f"{build_href(n)}#{s}", f"builds/{s}.md#build-{n}"))
    return rows


def _row(id_, n, member, b, url, source):
    # conv. 11 names the field source_ref; `source` carries the same value for readers that use the short name
    return {"id": id_, "build": n, "member": member, "title": b["meta"].get("title") or None, "url": url,
            "source": source, "source_ref": source, "first_hash": first_hash(b)}


def write_manifest(m, root=None):
    path = Path(root or m.root) / "archive" / "manifest.json"
    text = dump(manifest(m))
    if path.exists() and read(path) == text:
        return "unchanged"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return "updated"
