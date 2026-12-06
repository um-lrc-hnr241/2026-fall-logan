#!/usr/bin/env python3
"""Cache-busting version stamp for the runtime set (phase-1 master 3.4, plan 09 Decision 4, p2-REVIEW item 7).

    python3 tools/stamp.py [--root DIR] [--check]

Order (no SHA cycle):
  1. D = sha256 over the sorted (path, bytes) pairs of the runtime set, EXCLUDING js/version.js, version.json, the stamp
     block in index.html and every `?v=<hash8>` query string in index.html and archive/**/*.html.
  2. write js/version.js = `export const VERSION = "<D[:8]>";` first;
  3. hash every module (js/**/*.js including version.js, vendor/**/*.js) and write ONE block into index.html between
     `<!-- importmap:start -->` and `<!-- importmap:end -->`: the import map (each module path -> path?v=<hash8>) plus the
     one-time `<link rel="modulepreload">` list (the static import graph of js/main.js). The block replaces the hand-written
     `<script type="importmap">` the first time. `<script src>` tags in index.html get `?v=<hash8>` too, because import maps
     do not apply to script tags;
  4. write version.json = {release: D[:8], source_commit, built}; the file is left as it is when D is unchanged, so `built`
     (and the commit it was built from) is preserved;
  5. stamp `?v=<hash8 of the target>` on local <link href> and <script src> in archive/**/*.html.

--check computes everything in memory and exits 1 (listing the stale files) if any file on disk differs. Nothing else runs.
Stdlib only. The stamp only touches index.html, js/version.js, version.json and archive/**/*.html.
"""
import argparse
import hashlib
import json
import posixpath
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ["index.html", ".nojekyll", "version.json", "js", "data", "archive", "vendor", "assets"]
SKIP_NAMES = {".DS_Store", "Thumbs.db"}
VERSION_JS = "js/version.js"
VERSION_JSON = "version.json"
START, END = "<!-- importmap:start", "<!-- importmap:end -->"
BLOCK_RE = re.compile(re.escape(START) + r".*?" + re.escape(END), re.S)
BARE_MAP_RE = re.compile(r'<script type="importmap">.*?</script>', re.S)
VQ_RE = re.compile(r"\?v=[0-9a-f]{8}(?=[\"'#])")
PLACEHOLDER = "<!-- importmap -->"
# local <script src> / <link href> (no scheme, no //, no #, no data:)
SCRIPT_RE = re.compile(r'(<script\b[^>]*?\bsrc=")([^"?#:]+?)(?:\?v=[0-9a-f]{8})?(")')
LINK_RE = re.compile(r'(<link\b[^>]*?\bhref=")([^"?#:]+?)(?:\?v=[0-9a-f]{8})?(")')
IMPORT_RE = re.compile(
    r"""(?:^|[;\s])(?:import|export)\s+(?:[^;'"]*?\s+from\s+)?["']([^"']+)["']""", re.M)
DYN_IMPORT_RE = re.compile(r"""\bimport\(\s*["']([^"']+)["']\s*\)""")
BARE = {"three": "vendor/three/three.module.js"}
BARE_PREFIX = {"three/addons/": "vendor/three/addons/"}


def h8(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:8]


def runtime_files(root: Path):
    """Sorted posix relative paths of every runtime-set file under root."""
    out = []
    for top in RUNTIME:
        p = root / top
        if p.is_file():
            out.append(top)
        elif p.is_dir():
            out += [f.relative_to(root).as_posix() for f in p.rglob("*") if f.is_file() and f.name not in SKIP_NAMES]
    return sorted(out)


def normalize(rel: str, data: bytes) -> bytes:
    """Bytes as they count toward D: stamp block and ?v= queries removed."""
    if rel == "index.html":
        t = data.decode("utf-8")
        t = BLOCK_RE.sub(PLACEHOLDER, t) if START in t else BARE_MAP_RE.sub(PLACEHOLDER, t, count=1)
        return VQ_RE.sub("", t).encode("utf-8")
    if rel.startswith("archive/") and rel.endswith(".html"):
        return VQ_RE.sub("", data.decode("utf-8")).encode("utf-8")
    return data


def digest(root: Path) -> str:
    """Payload digest D (full hex) of the runtime set under root."""
    h = hashlib.sha256()
    for rel in runtime_files(root):
        if rel in (VERSION_JS, VERSION_JSON):
            continue
        data = normalize(rel, (root / rel).read_bytes())
        h.update(rel.encode("utf-8") + b"\0" + str(len(data)).encode() + b"\0" + data)
    return h.hexdigest()


def version_js(d8: str) -> str:
    return f'// written by tools/stamp.py; do not edit. VERSION = payload digest D[:8] (master 3.4)\nexport const VERSION = "{d8}";\n'


def module_files(root: Path, files):
    return [r for r in files if r.endswith(".js") and (r.startswith("js/") or r.startswith("vendor/"))]


def resolve(spec: str, importer: str):
    """Module specifier -> repo-relative path (or None for URLs/unknown bare specifiers)."""
    if spec in BARE:
        return BARE[spec]
    for pre, tgt in BARE_PREFIX.items():
        if spec.startswith(pre):
            return tgt + spec[len(pre):]
    if spec.startswith("./") or spec.startswith("../"):
        return posixpath.normpath(posixpath.join(posixpath.dirname(importer), spec))
    return None


def static_graph(root: Path, entry: str, contents):
    """BFS over static imports from entry; returns the ordered list of reachable files (entry first)."""
    seen, order, queue = {entry}, [], [entry]
    while queue:
        cur = queue.pop(0)
        order.append(cur)
        text = contents(cur)
        for spec in IMPORT_RE.findall(text):
            dep = resolve(spec, cur)
            if dep and dep not in seen and (root / dep).is_file():
                seen.add(dep)
                queue.append(dep)
    return order


def lazy_modules(root: Path, static, hashes, contents):
    """Modules reached only through dynamic import() from the static graph (and their own static imports), in discovery order.
    P3-02: they get a low-priority modulepreload so the train, dialogue and landmark code is cached before first use."""
    seen, order, queue = set(static), [], []
    def dyn(rel):
        return [t for t in (resolve(s, rel) for s in DYN_IMPORT_RE.findall(contents(rel))) if t and t in hashes]
    for rel in static:
        queue += dyn(rel)
    while queue:
        cur = queue.pop(0)
        if cur in seen:
            continue
        seen.add(cur)
        order.append(cur)
        for dep in static_graph(root, cur, contents)[1:] + dyn(cur):
            if dep not in seen:
                queue.append(dep)
    return order


def build_block(root: Path, hashes, contents):
    imports = {}
    for spec, tgt in BARE.items():
        if tgt in hashes:
            imports[spec] = f"./{tgt}?v={hashes[tgt]}"
    for rel in sorted(hashes):
        for pre, tgt in BARE_PREFIX.items():
            if rel.startswith(tgt):
                imports[pre + rel[len(tgt):]] = f"./{rel}?v={hashes[rel]}"
    for pre, tgt in BARE_PREFIX.items():
        imports[pre] = f"./{tgt}"  # fallback for files added without a restamp
    for rel in sorted(hashes):
        imports[f"./{rel}"] = f"./{rel}?v={hashes[rel]}"
    pre = static_graph(root, "js/main.js", contents) if "js/main.js" in hashes else []
    lines = [START + " written by tools/stamp.py; do not edit by hand -->",
             '<script type="importmap">', json.dumps({"imports": imports}, indent=2), "</script>"]
    lines += [f'<link rel="modulepreload" href="./{r}?v={hashes[r]}">' for r in pre]
    lines += [f'<link rel="modulepreload" href="./{r}?v={hashes[r]}" fetchpriority="low">' for r in lazy_modules(root, pre, hashes, contents)]
    lines.append(END)
    return "\n".join(lines)


def stamp_refs(text: str, here: str, hash_of):
    """Add ?v=<hash8> to local <script src>/<link href> in an HTML page at repo path `here`."""
    def sub(m):
        ref = m.group(2)
        if ref.startswith("/"):
            return m.group(0)
        tgt = posixpath.normpath(posixpath.join(posixpath.dirname(here), ref))
        h = hash_of(tgt)
        return f"{m.group(1)}{ref}?v={h}{m.group(3)}" if h else f"{m.group(1)}{ref}{m.group(3)}"
    return LINK_RE.sub(sub, SCRIPT_RE.sub(sub, text))


def git_head(root: Path) -> str:
    try:
        r = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True, text=True)
        return r.stdout.strip() if r.returncode == 0 else "unknown"
    except OSError:
        return "unknown"


def plan(root: Path, source_commit=None, now=None):
    """-> {relpath: new text} for every file the stamp owns (in memory; nothing written)."""
    root = Path(root)
    out = {}
    d8 = digest(root)[:8]
    out[VERSION_JS] = version_js(d8)
    files = runtime_files(root)
    if VERSION_JS not in files:
        files = sorted(files + [VERSION_JS])

    def raw(rel):
        return out[rel].encode("utf-8") if rel in out else (root / rel).read_bytes()

    hashes = {r: h8(raw(r)) for r in module_files(root, files)}
    cache = {}

    def contents(rel):
        if rel not in cache:
            cache[rel] = raw(rel).decode("utf-8", "replace")
        return cache[rel]

    def hash_of(rel):
        return h8(raw(rel)) if (rel in out or (root / rel).is_file()) else None

    idx = root / "index.html"
    if idx.is_file():
        t = idx.read_text(encoding="utf-8")
        block = build_block(root, hashes, contents)
        if START in t:
            t = BLOCK_RE.sub(lambda _: block, t)
        elif BARE_MAP_RE.search(t):
            t = BARE_MAP_RE.sub(lambda _: block, t, count=1)
        else:
            t = t.replace("</head>", block + "\n</head>", 1)
        out["index.html"] = stamp_refs(t, "index.html", hash_of)

    vj = root / VERSION_JSON
    old = None
    if vj.is_file():
        try:
            old = json.loads(vj.read_text(encoding="utf-8"))
        except ValueError:
            old = None
    if isinstance(old, dict) and old.get("release") == d8 and vj.read_text(encoding="utf-8").endswith("\n"):
        out[VERSION_JSON] = vj.read_text(encoding="utf-8")
    else:
        built = now or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        out[VERSION_JSON] = json.dumps({"release": d8, "source_commit": source_commit or git_head(root), "built": built},
                                       indent=2) + "\n"

    for rel in files:
        if rel.startswith("archive/") and rel.endswith(".html"):
            t = (root / rel).read_text(encoding="utf-8")
            out[rel] = stamp_refs(t, rel, hash_of)
    return out


def stale(root: Path, planned):
    bad = []
    for rel, text in planned.items():
        p = Path(root) / rel
        if not p.is_file() or p.read_bytes() != text.encode("utf-8"):
            bad.append(rel)
    return bad


def write(root: Path, planned):
    changed = stale(root, planned)
    # version.js first (master 3.4 step 2), then the rest
    for rel in sorted(changed, key=lambda r: (r != VERSION_JS, r)):
        p = Path(root) / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(planned[rel].encode("utf-8"))
    return changed


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--root", default=str(ROOT), help="site root holding the runtime set (default: this repo)")
    ap.add_argument("--check", action="store_true", help="exit 1 if any stamped file is stale; writes nothing")
    ap.add_argument("--source-commit", help="override version.json source_commit (default: git HEAD of --root)")
    a = ap.parse_args(argv)
    root = Path(a.root).resolve()
    if not (root / "index.html").is_file():
        print(f"stamp: no index.html under {root}", file=sys.stderr)
        return 2
    planned = plan(root, a.source_commit)
    d8 = digest(root)[:8]
    if a.check:
        bad = stale(root, planned)
        if bad:
            print(f"stamp --check: STALE ({len(bad)} files): " + ", ".join(bad[:12]) + (" ..." if len(bad) > 12 else "")
                  + "  -> run python3 tools/stamp.py")
            return 1
        print(f"stamp --check: ok, release {d8}, {len(planned)} stamped files current")
        return 0
    changed = write(root, planned)
    print(f"stamp: release {d8}; wrote {len(changed)} of {len(planned)} stamped files")
    return 0


if __name__ == "__main__":
    sys.exit(main())
