#!/usr/bin/env python3
"""Build-link rule: a dialogue reply may open a Build only if the named thinker is
mentioned at least MIN_MENTIONS times in some single paper on that Build
(content/builds/*.md and content/team/*.md; a paper is one '## Build N' section)."""
import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIN_MENTIONS = 3
HEAD = re.compile(r"^## Build (\d+)\s*$", re.M)


def papers(root=ROOT):
    """Yield (file, build_number, body) for every Build section."""
    files = sorted(glob.glob(os.path.join(root, "content", "builds", "*.md")) +
                   glob.glob(os.path.join(root, "content", "team", "*.md")))
    for f in files:
        parts = HEAD.split(open(f, encoding="utf-8").read())
        for i in range(1, len(parts) - 1, 2):
            yield f, int(parts[i]), parts[i + 1]


def best_mentions(terms, build, root=ROOT):
    """Highest mention count of any term list within one paper on that Build."""
    best = 0
    for _f, b, body in papers(root):
        if b == build:
            best = max(best, sum(len(re.findall(r"\b%s" % re.escape(t), body)) for t in terms))
    return best


def check_link(thinker_id, build_id, thinkers, root=ROOT):
    """Return None if allowed, else an error string. build_id like 'build-3'."""
    m = re.fullmatch(r"build-(\d+)", build_id)
    if not m:
        return None  # not a Build link (e.g. a host page)
    if thinker_id not in thinkers:
        return "unknown thinker '%s'" % thinker_id
    n = best_mentions(thinkers[thinker_id]["terms"], int(m.group(1)), root)
    if n < MIN_MENTIONS:
        return ("reply opens %s for thinker '%s', but no paper on that Build mentions them "
                "%d times (best: %d)" % (build_id, thinker_id, MIN_MENTIONS, n))
    return None


def builds_for(terms, root=ROOT):
    return sorted({b for _f, b, _t in papers(root) if best_mentions(terms, b, root) >= MIN_MENTIONS})


if __name__ == "__main__":
    import json
    th = json.load(open(os.path.join(ROOT, "content", "dialogue", "thinkers.src.json")))
    err = check_link(sys.argv[1], sys.argv[2], th)
    print(err or "ok")
    sys.exit(1 if err else 0)
