#!/usr/bin/env python3
"""Release content audit (`src:audit_release`; phase-1 master 3.3/3.4, p2 master K20/K22, P2-08).

    python3 -I tests/audit_release.py [--root DIR] [--json]

Runs on a repo checkout or on release.py's exact staging tree. Exit 1 if any check fails. Checks:
  illusion   K22 allow-list: town data, JS string literals and the landing page name no Delos/Mesa/Ford/Bernard and no
             modern or lab kinds; named crowd figures come from the park cast allow-list (plus Sweetwater, Mariposa).
             A member's chosen host (`character` and `sub` of a kind:"host" place) is team content and is not scanned.
  dialogue   no show dialogue anywhere in the runtime set (the Ford epigraph and the fx.js easter-egg lines stay out).
  media      the only show asset is assets/audio/main-title.mp3: no other audio, no video, images only under archive/,
             no stills or logos by file name.
  external   no external assets: no http(s):// or // in script/link/img/source/iframe tags, CSS url()/@import, or JS
             import/fetch (plain <a href> links out are fine).
  secrets    no keys, tokens, private keys or .env files anywhere in the tree (runtime set + source set).
  attribution no AI-assistant attribution lines anywhere in the tree.
  size       K20: own JS (js/**/*.js) per-file gzip sum <= 205,000 bytes; every file < 50 MB; runtime set < 25 MB.
Stdlib only."""
import argparse
import gzip
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import release  # noqa: E402  (minify_js: size is measured on minified own JS)

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ["index.html", ".nojekyll", "version.json", "js", "data", "archive", "vendor", "assets"]
SKIP_DIRS = {".git", "node_modules", "__pycache__", "out"}
TEXT_EXT = {".html", ".js", ".mjs", ".json", ".css", ".md", ".py", ".txt", ".svg", ".yml", ".yaml", ".toml", ".sh",
            ".cfg", ".ini", ".env", ""}

OWN_JS_GZIP_MAX = 215_000  # Dec 6 lead: +10 KB for the 17 location detail passes (place geometry is code); was 205_000. P3-20: measured on the minified release output (186,005 B) + ~10% headroom; unminified source is 274,068 B so audit the built dir, not the checkout; was 280_000 temporary, 260_000; K20 (raised Dec 5 by the lead to cover the rest of phase 3: ride, region map, solids, trails, ambient; was 230_000, before that 205_000; P3-20 should minify the release build and bring this back down): own JS <= 205 KB per-file gzip; phase 3 adds dialogue, train, landmarks, open world
FILE_MAX = 50 * 1024 * 1024  # GitHub warning limit (plan 09 dependency 07)
RUNTIME_MAX = 25 * 1024 * 1024  # plan 09: keep the total under about 25 MB

# K22: Jonah's Q1 override allows park characters, names and places. Still banned: Ford, Bernard, Delos, Mesa, lab kinds.
# "mesa" as a landform (lowercase kind/label, e.g. "Low mesa") is allowed scenery; the Delos HQ "Mesa" (capitalised,
# "the Mesa", "Mesa Hub/HQ") is banned. Phase-2 biome uses the landform word (merge Dec 5).
BANNED_WORDS = re.compile(r"\b(delos|ford|bernard|lab|laboratory|cold storage|livestock management|the mesa|mesa\s+(?:hub|hq|gold))\b|(?-i:\bMesa\b)", re.I)
MODERN_KINDS = re.compile(r"\b(lab|elevator|tablet|car|truck|helicopter|drone|laptop|computer|phone|screen|monorail|"
                          r"server|robot|android)\b", re.I)
PARK_CAST = {"Dolores", "Teddy", "Man in Black", "Maeve", "Clementine", "Sheriff", "William", "Logan", "Hector",
             "Armistice", "Peter Abernathy", "Lawrence", "Angela", "Kissy", "Sweetwater", "Mariposa",
             # owner-approved show folk of Sweetwater (town.json names carry a " · S1E#" suffix, stripped before matching) and scene figures
             "Mariposa Bartender", "Maurice", "Walter", "Cookie", "Marti", "Deputy Foss", 'Samuel "Walrus"', "Tenderloin", "Deputy Roe",
             "Craig", "Horace Calhoun", "Holden", "Sheriff Reed", "Lawrence's Daughter", "Major Craddock", "El Lazo", "Slim Miller"}
DIALOGUE = [re.compile(p, re.I) for p in (
    r"journey\s+inward", r"violent\s+delights", r"look\s+like\s+anything\s+to\s+me", r"robert\s+ford\s*[·:-]",
    r"bring\s+yourself\s+back\s+online", r"have\s+you\s+ever\s+questioned\s+the\s+nature")]
AUDIO_OK = {"assets/audio/main-title.mp3"}
AUDIO_EXT = {".mp3", ".ogg", ".wav", ".m4a", ".aac", ".flac", ".opus", ".weba"}
VIDEO_EXT = {".mp4", ".webm", ".mov", ".m4v", ".avi", ".mkv"}
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif", ".bmp", ".svg", ".ico"}
SHOW_NAME = re.compile(r"(hbo|westworld|logo|still|screencap|screenshot|frame-?\d)", re.I)

EXT_TAG = re.compile(r"""<(script|link|img|source|iframe|embed|object|video|audio|track|image|use)\b[^>]*?"""
                     r"""\b(?:src|href|srcset|data|poster|xlink:href)\s*=\s*["']\s*(?:https?:)?//""", re.I)
EXT_CSS = re.compile(r"""(?:url\(\s*["']?\s*(?:https?:)?//|@import\s+["'](?:https?:)?//)""", re.I)
EXT_JS = re.compile(r"""(?:\bfrom\s*["'](?:https?:)?//|\bimport\s*\(\s*["'](?:https?:)?//|\bfetch\s*\(\s*["'](?:https?:)?//|"""
                    r"""\bnew\s+URL\s*\(\s*["'](?:https?:)?//|\bimportScripts\s*\(\s*["'](?:https?:)?//|"""
                    r"""\.src\s*=\s*["'](?:https?:)?//)""", re.I)

# secret and attribution patterns are assembled from pieces so this file does not match itself
_K = "KEY"
SECRETS = [re.compile(p) for p in (
    "AK" + r"IA[0-9A-Z]{16}",
    r"(?<![A-Za-z0-9_])gh[pousr]_" + r"[A-Za-z0-9]{36,}",
    "github" + r"_pat_[A-Za-z0-9_]{50,}",
    r"(?<![A-Za-z0-9_-])s" + r"k-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}",
    r"xox[abprs]" + r"-[A-Za-z0-9-]{10,}",
    "AI" + r"za[0-9A-Za-z_-]{35}",
    r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE " + _K + "-----",
    r"(?i)\b(?:api[_-]?key|secret|passw(?:or)?d|access[_-]?token|auth[_-]?token)\b\s*[:=]\s*[\"'][A-Za-z0-9/+_\-.]{20,}[\"']",
)]
SECRET_FILES = re.compile(r"(^|/)(\.env(\..*)?|id_rsa|id_ed25519|.*\.pem|.*\.p12|.*\.key|credentials\.json|\.netrc)$")
ATTRIBUTION = [re.compile(p, re.I) for p in (
    r"co-authored-by:\s*" + "cla" + "ude", "generated\\s+with\\s+\\[?" + "cla" + "ude", "noreply@" + "anthro" + "pic\\.com",
    "cla" + "ude\\.com/" + "cla" + "ude-code", "cla" + "ude\\.ai/code", "cla" + "ude-session:",
    r"generated\s+(?:by|with)\s+(?:chat\s?gpt|copilot|an?\s+ai\b)")]


class Report:
    def __init__(self):
        self.rows = []

    def add(self, check, ok, detail):
        self.rows.append((check, bool(ok), detail))

    @property
    def failed(self):
        return [r for r in self.rows if not r[1]]


def walk(root, tops=None):
    """Sorted posix relpaths of files under root (or under the named top-level entries)."""
    root = Path(root)
    starts = [root / t for t in tops] if tops else [root]
    out = []
    for s in starts:
        if s.is_file():
            out.append(s.relative_to(root).as_posix())
        elif s.is_dir():
            for f in s.rglob("*"):
                rel = f.relative_to(root)
                if f.is_file() and not (set(rel.parts[:-1]) & SKIP_DIRS) and f.name != ".DS_Store":
                    out.append(rel.as_posix())
    return sorted(set(out))


def runtime(root):
    """Runtime set plus the redirect stubs (root *.html other than index.html) when auditing a staging tree."""
    files = walk(root, RUNTIME)
    files += [p.name for p in Path(root).glob("*.html") if p.name != "index.html"]
    return sorted(set(files))


def read(root, rel):
    return (Path(root) / rel).read_text(encoding="utf-8", errors="replace")


def strip_js_comments(text):
    text = re.sub(r"/\*.*?\*/", " ", text, flags=re.S)
    return re.sub(r"(?m)(^|[^:\"'\\])//.*$", r"\1", text)


JS_STR = re.compile(r'"((?:[^"\\\n]|\\.)*)"|\'((?:[^\'\\\n]|\\.)*)\'|`((?:[^`\\]|\\.)*)`', re.S)


def html_text(text):
    text = re.sub(r"<(script|style)\b.*?</\1>", " ", text, flags=re.S | re.I)
    return re.sub(r"<[^>]+>", " ", text)


# ---- checks -------------------------------------------------------------------------------------------------------
def check_illusion(root, rep):
    bad = []
    town = Path(root) / "data/town.json"
    if town.is_file():
        data = json.loads(town.read_text(encoding="utf-8"))

        def visit(node, path, host=False):
            if isinstance(node, dict):
                host = host or node.get("kind") == "host"
                for k, v in node.items():
                    if host and k in ("character", "sub"):
                        continue  # the member's chosen host on their own page: team content (phase-1 T07 rule)
                    if k in ("href",):
                        continue
                    if k in ("kind", "type") and isinstance(v, str) and MODERN_KINDS.search(v.replace("-", " ").replace("_", " ")):
                        bad.append(f"data/town.json {path}.{k}: modern/lab kind {v!r}")
                    visit(v, f"{path}.{k}", host)
            elif isinstance(node, list):
                for i, v in enumerate(node):
                    visit(v, f"{path}[{i}]", host)
            elif isinstance(node, str):
                m = BANNED_WORDS.search(node.replace("-", " ").replace("_", " "))
                if m:
                    bad.append(f"data/town.json {path}: {m.group(0)!r} in {node[:60]!r}")
        visit(data, "$")
        figs = (data.get("crowd") or {}).get("figures") or []
        for i, f in enumerate(figs):
            name = f.get("name") if isinstance(f, dict) else None
            if name and re.split(r"\s*·\s*S\d+E\d+\s*$", name)[0].strip() not in PARK_CAST:
                bad.append(f"data/town.json crowd.figures[{i}].name {name!r} is not on the park cast allow-list")
    for rel in walk(root, ["js"]):
        if not rel.endswith((".js", ".mjs")):
            continue
        for m in JS_STR.finditer(strip_js_comments(read(root, rel))):
            s = next(g for g in m.groups() if g is not None)
            w = BANNED_WORDS.search(s.replace("-", " ").replace("_", " "))
            if w:
                bad.append(f"{rel}: string {s[:60]!r} names {w.group(0)!r}")
    idx = Path(root) / "index.html"
    if idx.is_file():
        w = BANNED_WORDS.search(html_text(idx.read_text(encoding="utf-8")))
        if w:
            bad.append(f"index.html: visible text names {w.group(0)!r}")
    rep.add("illusion", not bad, "; ".join(bad[:8]) or "town data, JS strings and landing page clear (K22 allow-list)")


EPISODE_SRC = re.compile(r"^S[12]E\d+")


def strip_approved_overhead(rel, text):
    """data/dialogue/*.json: remove "overhead" values whose "overheadSrc" starts with an episode code (owner-approved verified
    show quotes); every other text, and every other field of those files, is still scanned."""
    if not re.fullmatch(r"data/dialogue/[^/]+\.json", rel):
        return text
    try:
        doc = json.loads(text)
    except ValueError:
        return text
    if not isinstance(doc, dict) or not isinstance(doc.get("overhead"), str):
        return text
    if not (isinstance(doc.get("overheadSrc"), str) and EPISODE_SRC.match(doc["overheadSrc"])):
        return text
    doc["overhead"] = ""
    return json.dumps(doc, ensure_ascii=False)


def self_test():
    quote = "Consciousness isn't a journey upward, but a journey inward."
    ok = json.dumps({"overhead": quote, "overheadSrc": "S1E10 The Bicameral Mind"})
    assert quote not in strip_approved_overhead("data/dialogue/arnold.json", ok)
    for rel, doc in (("data/dialogue/a.json", {"overhead": quote}), ("data/dialogue/a.json", {"overhead": quote, "overheadSrc": "a blog"}),
                     ("data/other.json", {"overhead": quote, "overheadSrc": "S1E10"})):
        assert quote in strip_approved_overhead(rel, json.dumps(doc)), (rel, doc)
    both = json.dumps({"overhead": quote, "overheadSrc": "S2E1", "lines": [quote]})
    assert quote in strip_approved_overhead("data/dialogue/a.json", both)  # the same text in any other field still counts
    print("audit_release self-test: ok")


def check_dialogue(root, rep, files):
    bad = []
    for rel in files:
        if Path(rel).suffix.lower() not in TEXT_EXT or rel.startswith("vendor/"):
            continue
        t = strip_approved_overhead(rel, read(root, rel))
        for p in DIALOGUE:
            m = p.search(t)
            if m:
                bad.append(f"{rel}: {m.group(0)!r}")
    rep.add("dialogue", not bad, "; ".join(bad[:8]) or "no show dialogue")


def check_media(root, rep, files):
    bad = []
    for rel in files:
        ext = Path(rel).suffix.lower()
        if ext in AUDIO_EXT and rel not in AUDIO_OK:
            bad.append(f"{rel}: audio other than the approved track")
        elif ext in VIDEO_EXT:
            bad.append(f"{rel}: video")
        elif ext in IMAGE_EXT and not rel.startswith("archive/"):
            bad.append(f"{rel}: image outside archive/")
        if ext in AUDIO_EXT | VIDEO_EXT | IMAGE_EXT and SHOW_NAME.search(Path(rel).name) and rel not in AUDIO_OK:
            bad.append(f"{rel}: file name looks like a show still or logo")
    rep.add("media", not bad, "; ".join(bad[:8]) or "only show asset is assets/audio/main-title.mp3")


def check_external(root, rep, files):
    bad = []
    for rel in files:
        ext = Path(rel).suffix.lower()
        if ext not in (".html", ".css", ".js", ".mjs", ".json"):
            continue
        t = read(root, rel)
        pats = []
        if ext == ".html":
            pats = [EXT_TAG, EXT_CSS, EXT_JS]
        elif ext == ".css":
            pats = [EXT_CSS]
        elif ext in (".js", ".mjs"):
            t = strip_js_comments(t)
            pats = [EXT_JS, EXT_CSS]
        for p in pats:
            m = p.search(t)
            if m:
                bad.append(f"{rel}: {m.group(0)[:80]!r}")
    rep.add("external", not bad, "; ".join(bad[:8]) or "no external assets")


def check_secrets(root, rep, files):
    bad = []
    for rel in files:
        if SECRET_FILES.search(rel):
            bad.append(f"{rel}: secret-looking file")
            continue
        if Path(rel).suffix.lower() not in TEXT_EXT:
            continue
        t = read(root, rel)
        for p in SECRETS:
            m = p.search(t)
            if m:
                bad.append(f"{rel}: {m.group(0)[:12]}...")
    rep.add("secrets", not bad, "; ".join(bad[:8]) or "no keys, tokens or private keys")


def check_attribution(root, rep, files):
    bad = []
    for rel in files:
        if Path(rel).suffix.lower() not in TEXT_EXT:
            continue
        t = read(root, rel)
        for p in ATTRIBUTION:
            m = p.search(t)
            if m:
                bad.append(f"{rel}: {m.group(0)!r}")
    rep.add("attribution", not bad, "; ".join(bad[:8]) or "no AI attribution lines")


def own_js_gzip(root):
    total, per = 0, {}
    for rel in walk(root, ["js"]):
        if rel.endswith(".js"):
            raw = (Path(root) / rel).read_text(encoding="utf-8")
            try:  # the release minifies own JS (idempotent), so a checkout and a built dir measure the same
                raw = release.minify_js(raw)
            except ValueError:
                pass
            n = len(gzip.compress(raw.encode("utf-8"), compresslevel=9, mtime=0))
            per[rel] = n
            total += n
    return total, per


def check_size(root, rep, files):
    bad = []
    total, _ = own_js_gzip(root)
    if total > OWN_JS_GZIP_MAX:
        bad.append(f"own JS per-file gzip {total:,} B > {OWN_JS_GZIP_MAX:,} (K20)")
    size = 0
    for rel in files:
        n = (Path(root) / rel).stat().st_size
        size += n
        if n >= FILE_MAX:
            bad.append(f"{rel}: {n:,} B >= 50 MB")
    if size > RUNTIME_MAX:
        bad.append(f"runtime set {size:,} B > 25 MB")
    rep.add("size", not bad, "; ".join(bad) or f"own JS gzip {total:,} B <= {OWN_JS_GZIP_MAX:,}; runtime set {size:,} B")


def audit(root):
    root = Path(root)
    rep = Report()
    rt = runtime(root)
    every = walk(root)
    check_illusion(root, rep)
    check_dialogue(root, rep, rt)
    check_media(root, rep, rt)
    check_external(root, rep, rt)
    check_secrets(root, rep, every)
    check_attribution(root, rep, every)
    check_size(root, rep, rt)
    return rep


def main(argv=None):
    ap = argparse.ArgumentParser(description="release content audit")
    ap.add_argument("--root", default=str(ROOT), help="tree to audit (repo checkout or release staging)")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--self-test", action="store_true", help="run the dialogue-exemption rule self-test and exit")
    a = ap.parse_args(argv)
    if a.self_test:
        self_test()
        return 0
    rep = audit(Path(a.root).resolve())
    if a.json:
        print(json.dumps([{"check": c, "ok": ok, "detail": d} for c, ok, d in rep.rows], indent=1))
    else:
        for c, ok, d in rep.rows:
            print(f"{'PASS' if ok else 'FAIL'} {c}: {d}")
    print(f"audit_release: {'ok' if not rep.failed else 'FAILED ' + ','.join(r[0] for r in rep.failed)} "
          f"({len(rep.rows) - len(rep.failed)}/{len(rep.rows)})")
    return 1 if rep.failed else 0


if __name__ == "__main__":
    sys.exit(main())
