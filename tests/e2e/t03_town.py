"""T03 town.json: the builder's validator (tools/validate_town.py --hrefs) PLUS the verifier's own checks:
status computed from my own scan of content/ (no hardcoded 'coming' builds), papers[]/missing from the same scan,
every href file+anchor exists (case-exact), gate at the south edge, church within 3 m of (0,0), every member has a host.
No browser. Reads ctx.root (a site/repo root holding data/, archive/, content/, tools/)."""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import inventory as inv  # noqa: E402
from lib import Checks, exact_case_exists  # noqa: E402

ID, NAME = "T03", "town.json valid"
INDIVIDUAL, TEAM = [1, 3, 4, 5, 7, 8], [2, 6]  # Build 8 is individual (Build-Directions; R8 Q13) (which builds are individual vs team, not which are open)


def has_body(md_path, n):
    """True if md file has a '## Build n' section with at least one real paragraph."""
    if not md_path.is_file():
        return False
    for title, lines in inv.parse_md_sections(md_path.read_text(encoding="utf-8"), 2):
        if title.strip() == f"Build {n}":
            return any(b["type"] == "p" and b["text"] for b in inv.md_blocks(lines))
    return False


def nonempty_json(p):
    try:
        v = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    return bool(v)


def run(ctx):
    c = Checks(ID, NAME)
    root = Path(ctx.root)
    tj = root / "data" / "town.json"
    try:
        town = json.loads(tj.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        c.ok(False, f"data/town.json unreadable: {e}")
        return c
    places = {p["id"]: p for p in town.get("places", [])}
    c.ok(len(places) == len(town.get("places", [])), "place ids unique")

    # 1. the builder's validator, with href checks on (only meaningful on a repo root with tools/)
    v = root / "tools" / "validate_town.py"
    if v.is_file():
        r = subprocess.run([sys.executable, "-I", str(v), str(tj), "--hrefs", str(root)], capture_output=True, text=True, cwd=str(root))
        c.ok(r.returncode == 0, f"tools/validate_town.py --hrefs exits 0 ({(r.stdout + r.stderr).strip()[:200]})")
    else:
        c.ok(False, "tools/validate_town.py missing")

    # 2. my own scan of content/
    members_json = root / "content" / "members.json"
    stems = [m["stem"] for m in json.loads(members_json.read_text(encoding="utf-8"))] if members_json.is_file() else []
    c.ok(len(stems) >= 6, f"content/members.json lists the members ({stems})")
    papers = {}  # build -> [stems with a body]
    for n in INDIVIDUAL:
        papers[n] = [s for s in sorted(stems) if has_body(root / "content" / "builds" / f"{s}.md", n)]
    for n in TEAM:
        papers[n] = ["team"] if has_body(root / "content" / "team" / f"build-{n}.md", n) else []

    for n in INDIVIDUAL + TEAM:
        pid = f"build-{n}"
        p = places.get(pid)
        if not p:
            c.ok(False, f"{pid}: place missing")
            continue
        want = "open" if papers[n] else "coming"
        c.ok(p.get("status") == want, f"{pid}: status {p.get('status')!r} == {want!r} (from content/: {papers[n] or 'no text yet'})")
        got = [x.get("member") for x in p.get("papers", [])]
        c.ok(sorted(got) == sorted(papers[n]), f"{pid}: papers[] members {sorted(got)} == scanned {sorted(papers[n])}")
        if n in INDIVIDUAL:
            c.ok(sorted(p.get("missing", [])) == sorted(set(stems) - set(papers[n])), f"{pid}: missing {sorted(p.get('missing', []))} == members without a paper")
        else:
            c.ok(p.get("missing", []) == [], f"{pid}: team build has no missing list")
    for pid, probe in (("dreams", "gallery.json"), ("cornerstone", "bibliography.json")):
        p = places.get(pid)
        want = "open" if nonempty_json(root / "content" / probe) else "coming"
        c.ok(bool(p) and p.get("status") == want, f"{pid}: status {p and p.get('status')!r} == {want!r} (content/{probe})")
    c.ok(places.get("gate", {}).get("status") == "open", "gate: open")
    for s in stems:
        p = places.get(f"host-{s}")
        c.ok(bool(p) and p.get("status") == "open" and p.get("kind") == "host", f"host-{s}: present, kind host, open")

    # 3. every href and papers[].href: file exists with exact case, and the #anchor exists in it
    arch = root
    cache = {}
    for pid, p in places.items():
        hrefs = [(pid, p.get("href"))] + [(f"{pid}.papers[{x.get('member')}]", x.get("href")) for x in p.get("papers", [])]
        for label, href in hrefs:
            if not href:
                c.ok(False, f"{label}: no href")
                continue
            if href.startswith("/") or "://" in href:
                c.ok(False, f"{label}: href must be relative to the site root: {href}")
                continue
            path, _, frag = href.partition("#")
            ok = (arch / path).is_file() and exact_case_exists(arch, path)
            c.ok(ok, f"{label}: {href} file exists (case-exact)")
            if ok and frag:
                if path not in cache:
                    cache[path] = inv.Page((arch / path).read_text(encoding="utf-8"))
                c.ok(frag in cache[path].ids, f"{label}: anchor #{frag} exists in {path}")

    # 4. layout facts
    zs = {pid: p["pos"][1] for pid, p in places.items()}
    c.ok(zs.get("gate") == max(zs.values()), "gate is the southernmost place (max z)")
    ch = [p for p in places.values() if p.get("variant") == "church"]
    c.ok(len(ch) == 1 and (ch[0]["pos"][0] ** 2 + ch[0]["pos"][1] ** 2) ** 0.5 <= 3.0, f"exactly one church, within 3 m of (0,0): {[p['pos'] for p in ch]}")
    b = town.get("bounds", {})
    inside = all(b["x"][0] <= p["pos"][0] <= b["x"][1] and b["z"][0] <= p["pos"][1] <= b["z"][1] for p in places.values()) if b else False
    c.ok(inside, "every place inside bounds")
    sp = town.get("spawn", {}).get("pos")
    c.ok(bool(sp) and sp[1] < zs.get("gate", 0), f"spawn {sp} is inside the gate (north of z={zs.get('gate')})")
    return c
