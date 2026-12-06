"""Host quotes: validation and the approved-only data/quotes.json (WP3, master 3.3).

content/quotes.json   [{stem, text, source_ref, approved}]   proposed, then approved by Jonah (never by a tool)
data/quotes.json      {stem: [{text, source, href, file}]}   ONLY approved entries; what the host panel reads

A quote is valid when, after normalizing curly quotes, whitespace and * markers, its text is a verbatim
substring of ONE `p` block in the host's own files (content/builds/<stem>.md or content/journals/<stem>.md),
in the section named by source_ref. Never a passage:, blockquote, list or subhead. Third-party quoted
material is rejected by the quotation-mark rule (no quote marks at all in a candidate; for approved
entries at most 40 percent of the text inside quotation marks).
"""

import json
import re
from pathlib import Path

from lib_parse import INDIVIDUAL, TEAM, norm, parse_builds, parse_journals, plain, read, slug

MIN_LEN, MAX_LEN, MAX_QUOTED = 30, 220, 0.40
OVERHEAD_MAX = 115  # approved quotes are shown on a card over the host's head (P3-09b); longer ones fail the build
QUOTE_CHARS = "\"“”‘’«»"


def own_blocks(m_or_root, stem):
    """-> [(source_ref, file, label, anchor, p_text)] for every `p` block in the member's own files."""
    root = Path(m_or_root) if isinstance(m_or_root, (str, Path)) else Path(m_or_root.root)
    out = []
    f = root / "content" / "builds" / f"{stem}.md"
    if f.exists():
        for b in parse_builds(read(f)):
            if b["n"] in INDIVIDUAL:
                for k, t in b["blocks"]:
                    if k == "p":
                        out.append((f"builds/{stem}.md#build-{b['n']}", f"builds/{stem}.md", f"Build {b['n']}",
                                    f"build-{b['n']}", t))
    f = root / "content" / "journals" / f"{stem}.md"
    if f.exists():
        for e in parse_journals(read(f)):
            for k, t in e["blocks"]:
                if k == "p":
                    out.append((f"journals/{stem}.md#{slug(e['title'])}", f"journals/{stem}.md", e["title"],
                                f"journal-{slug(e['title'])}", t))
    return out


def quoted_share(text):
    """Fraction of characters that sit inside quotation marks (straight or curly pairs)."""
    inside = 0
    for pat in (r'"[^"]*"', r"“[^”]*”", r"‘[^’]*’"):
        inside += sum(len(x) for x in re.findall(pat, text))
    return inside / max(len(text), 1)


def check_quote(root, q):
    """-> list of problems (empty = valid) for one {stem,text,source_ref,approved} entry."""
    probs = []
    for k in ("stem", "text", "source_ref", "approved"):
        if k not in q:
            return [f"missing field {k}"]
    if not isinstance(q["approved"], bool):
        probs.append("approved must be true or false")
    text = norm(q["text"])
    if not MIN_LEN <= len(text) <= MAX_LEN:
        probs.append(f"length {len(text)} outside {MIN_LEN}-{MAX_LEN}")
    if quoted_share(text) > MAX_QUOTED:
        probs.append("more than 40 percent of the text is inside quotation marks (third-party material)")
    if q.get("approved") is True and len(text) > OVERHEAD_MAX:
        probs.append(f"approved quote is {len(text)} characters; the overhead card allows {OVERHEAD_MAX}")
    blocks = own_blocks(root, q["stem"])
    if not blocks:
        probs.append(f"no files for host {q['stem']}")
        return probs
    same_section = [b for b in blocks if b[0] == q["source_ref"]]
    if not any(text in norm(b[4]) for b in blocks):
        probs.append("not a verbatim substring of any p block in the host's own files (invented, or another host's)")
    elif not any(text in norm(b[4]) for b in same_section):
        probs.append(f"found in the host's files but not in {q['source_ref']}")
    return probs


def load_content_quotes(root):
    f = Path(root) / "content" / "quotes.json"
    return json.loads(read(f)) if f.exists() else []


def check_all(root, quotes):
    errs = []
    for i, q in enumerate(quotes):
        for p in check_quote(root, q):
            errs.append(f"content/quotes.json[{i}] ({q.get('stem')}): {p}")
    return errs


def to_data(root, quotes):
    """Approved entries only -> {stem: [{text, source, href, file}]} (text is the plain, marker-free quote)."""
    out = {}
    for q in quotes:
        if q.get("approved") is not True:
            continue
        hit = next((b for b in own_blocks(root, q["stem"]) if b[0] == q["source_ref"]), None)
        if hit is None:
            raise ValueError(f"{q['source_ref']}: no such section for {q['stem']}")
        _, file, label, anchor, _ = hit
        out.setdefault(q["stem"], []).append({
            "text": plain(q["text"]), "source": label, "href": f"archive/members/{q['stem']}.html#{anchor}",
            "file": file})
    return {k: out[k] for k in sorted(out)}


def check_data(root, data, quotes):
    """Validate a data/quotes.json object against the sources and the approval state."""
    errs = []
    approved = {(q["stem"], norm(q["text"])) for q in quotes if q.get("approved") is True}
    for stem, items in data.items():
        for it in items:
            t = norm(it.get("text", ""))
            if (stem, t) not in approved:
                errs.append(f"data/quotes.json: {stem}: quote is not an approved entry of content/quotes.json: {t[:50]}")
            if not any(t in norm(b[4]) for b in own_blocks(root, stem)):
                errs.append(f"data/quotes.json: {stem}: not verbatim in the host's own files: {t[:50]}")
            if len(t) > MAX_LEN:
                errs.append(f"data/quotes.json: {stem}: longer than {MAX_LEN}")
    return errs


def write_data(root):
    """Validate content/quotes.json, then write data/quotes.json (approved only). -> (errors, status)."""
    root = Path(root)
    quotes = load_content_quotes(root)
    errs = check_all(root, quotes)
    if errs:
        return errs, "invalid"
    path = root / "data" / "quotes.json"
    if not path.parent.exists():
        return [], "absent"
    text = json.dumps(to_data(root, quotes), indent=1, ensure_ascii=False) + "\n"
    if path.exists() and read(path) == text:
        return [], "unchanged"
    path.write_text(text, encoding="utf-8")
    return [], "updated"
