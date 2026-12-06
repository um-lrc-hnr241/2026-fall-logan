#!/usr/bin/env python3
"""Release tooling (phase-1 master 3.4, plan 09). It NEVER pushes, never switches accounts and never commits.

  python3 tools/release.py build --tag TAG --out DIR [--target CLONE] [--pre REF] [--apply] [--record-pre]
      1. account guard: `gh api user --jq .login` must print joherm96 (else abort; --gh names the gh binary).
      2. `git archive TAG` of this repo into DIR/src (a clean tree: nothing untracked, nothing from the working copy).
      3. in DIR/src: validator (tools/validate_town.py), pipeline (tools/build_site.py --release), stamp (tools/stamp.py),
         then stamp --check, the test-hook leak check (below) and tests/audit_release.py.
      4. staging DIR/stage: with --target, `git archive PRE` of the target (PRE defaults to its HEAD) and the old root is
         deleted except .nojekyll, README.md and .git (the deleted set of master 3.4); then the runtime set, the source set
         and the redirect stubs from tools/redirects.json are copied in. Staging must hold nothing else.
      5. checks on staging: every deleted old file is recoverable from PRE (`git cat-file -e PRE:path`), every stub lands
         on an existing archive page and id, the leak check and stamp --check again.
      6. DIR/DIFF.md: added / changed / deleted paths of staging against the target's working tree (or empty tree).
      --record-pre  tags `maze-prelaunch` at PRE in the target (local tag only) and writes a git bundle to DIR/backups/.
      --apply       copies staging over the target clone (managed paths only; .git untouched), deletes the old root files
                    and prints `git status` plus the commit/push commands for the lead to run by hand.
  python3 tools/release.py redirects --old-site DIR [--archive ROOT]
      re-derives tools/redirects.json from the old Maze site (read only): one entry per old root page and every id/anchor
      found in its pages and scripts, mapped through content/redirects.json and the heading aliases below.
  python3 tools/release.py leaks [--root DIR]
      the test-hook leak check alone.
Stdlib only."""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import stamp  # noqa: E402

ACCOUNT = "joherm96"
RUNTIME = list(stamp.RUNTIME)
SOURCE = ["content", "tools", "tests", "README.md", "docs", "package.json", ".gitignore"]
KEEP_OLD = {".nojekyll", "README.md", ".git"}
REDIRECTS = "tools/redirects.json"
PRELAUNCH_TAG = "maze-prelaunch"


class ReleaseError(Exception):
    pass


def run(argv, cwd=None, check=True, **kw):
    r = subprocess.run(argv, cwd=cwd and str(cwd), capture_output=True, text=True, **kw)
    if check and r.returncode != 0:
        raise ReleaseError(f"{' '.join(map(str, argv))} exited {r.returncode}:\n{(r.stdout + r.stderr).strip()[-2000:]}")
    return r


# ---- 1. account guard ---------------------------------------------------------------------------------------------
def account_guard(gh="gh"):
    """Abort unless the active gh account is joherm96 (plan 09 Decision 7; never switches accounts)."""
    try:
        r = subprocess.run([gh, "api", "user", "--jq", ".login"], capture_output=True, text=True)
    except OSError as e:
        raise ReleaseError(f"account guard: cannot run {gh}: {e}")
    login = r.stdout.strip()
    if r.returncode != 0 or login != ACCOUNT:
        raise ReleaseError(f"account guard: gh is logged in as {login or '(nothing)'!r}, need {ACCOUNT!r}. "
                           f"Run `gh auth switch --user {ACCOUNT}` yourself; this script never switches accounts.")
    return login


# ---- 2. clean tree from a tag -------------------------------------------------------------------------------------
def archive_ref(repo, ref, dest):
    """`git archive ref` of repo, extracted into dest (which must not exist or be empty)."""
    dest = Path(dest)
    if dest.exists() and any(dest.iterdir()):
        raise ReleaseError(f"{dest} is not empty")
    dest.mkdir(parents=True, exist_ok=True)
    run(["git", "-C", str(repo), "rev-parse", "--verify", f"{ref}^{{commit}}"])
    with tempfile.TemporaryDirectory() as td:
        tar = Path(td) / "a.tar"
        run(["git", "-C", str(repo), "archive", "--format=tar", "-o", str(tar), ref])
        with tarfile.open(tar) as t:
            t.extractall(dest, filter="data") if hasattr(tarfile, "data_filter") else t.extractall(dest)
    return dest


# ---- 3. checks ----------------------------------------------------------------------------------------------------
LEAK_QUERY = re.compile(r"[?&](?:test|obs|perf|force3d)=1\b")
LEAK_GLOBAL = re.compile(r"""defineProperty\(\s*(?:window|win|globalThis|self)\s*,\s*["']__\w+|(?:window|globalThis|self)\.__\w+\s*=[^=]""")
HOOK_FILES = {"js/hooks.js"}
HOOK_DIRS = ("js/perf/",)
HOOK_GATE_NEAR = re.compile(r"flags\.(?:obs|test)\b|\(obs\|test\)=1|[?&](?:obs|test)=1")
HOOK_GATE = re.compile(r"if\s*\(\s*!\s*flags\.obs\s*\)\s*return")


def leak_check(root):
    """Test hooks must not leak into production paths. Returns a list of problems (empty = ok)."""
    root = Path(root)
    bad = []
    files = stamp.runtime_files(root)
    for rel in files:
        if re.search(r"(^|/)(tests?|fixtures?|__pycache__)(/|$)|\.test\.m?js$|_test\.py$|\.py$", rel):
            bad.append(f"{rel}: test or tool file inside the runtime set")
    for rel in files:
        if not rel.endswith((".html", ".js", ".json", ".css", ".mjs")) or rel.startswith("vendor/"):
            continue
        text = (root / rel).read_text(encoding="utf-8", errors="replace")
        is_js = rel.endswith((".js", ".mjs"))
        scan = text
        if is_js:  # comments may document the flags; strip // and /* */ comments before looking for links
            scan = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
            scan = re.sub(r"(?m)(^|\s)//.*$", r"\1", scan)
        for m in LEAK_QUERY.finditer(scan):
            if rel in HOOK_FILES:
                continue
            bad.append(f"{rel}: test flag {m.group(0)!r} in a production URL")
        if re.search(r"""["'](?:\.\./)*tests/""", scan):
            bad.append(f"{rel}: references tests/")
        if is_js:
            if re.search(r"(?m)^\s*debugger\s*;?\s*$", scan):
                bad.append(f"{rel}: debugger statement")
            if rel not in HOOK_FILES and not rel.startswith(HOOK_DIRS):
                for m in LEAK_GLOBAL.finditer(scan):  # allowed only right behind a ?obs=1/?test=1 gate
                    if not HOOK_GATE_NEAR.search(scan[max(0, m.start() - 300):m.start()]):
                        bad.append(f"{rel}: installs a window.__ test global without an ?obs=1/?test=1 gate")
    hooks = root / "js/hooks.js"
    if hooks.is_file() and not HOOK_GATE.search(hooks.read_text(encoding="utf-8")):
        bad.append("js/hooks.js: installHooks no longer returns early without ?obs=1/?test=1")
    return bad


def run_checks(src, log):
    py = sys.executable
    steps = [
        ("validator", [py, "-I", "tools/validate_town.py", "data/town.json", "--hrefs", "."]),
        ("pipeline", [py, "-I", "tools/build_site.py", "--release", "--root", "."]),
        ("stamp", [py, "-I", "tools/stamp.py", "--root", "."]),
        ("stamp --check", [py, "-I", "tools/stamp.py", "--root", ".", "--check"]),
    ]
    for name, argv in steps:
        if not (Path(src) / argv[2]).is_file():
            raise ReleaseError(f"{name}: {argv[2]} is missing from the tagged tree")
        r = run(argv, cwd=src, check=False)
        log(f"  {name}: exit {r.returncode}  {(r.stdout + r.stderr).strip().splitlines()[-1:] or ''}")
        if r.returncode != 0:
            raise ReleaseError(f"{name} failed:\n{(r.stdout + r.stderr).strip()[-2000:]}")
    leaks = leak_check(src)
    if leaks:
        raise ReleaseError("test hooks leak into production paths:\n  " + "\n  ".join(leaks))
    log("  leak check: ok")
    audit = Path(src) / "tests/audit_release.py"
    if audit.is_file():
        r = run([py, "-I", str(audit), "--root", "."], cwd=src, check=False)
        log(f"  audit_release: exit {r.returncode}")
        if r.returncode != 0:
            raise ReleaseError(f"audit_release failed:\n{(r.stdout + r.stderr).strip()[-2000:]}")
    else:
        log("  audit_release: tests/audit_release.py not in the tagged tree (skipped)")


# ---- redirects ----------------------------------------------------------------------------------------------------
def stub_html(page, entry):
    to = entry["to"]
    table = json.dumps(entry.get("fragments", {}), separators=(",", ":"), sort_keys=True)
    esc = to.replace("&", "&amp;").replace('"', "&quot;")
    return ("<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n"
            f"<title>Moved: {page}</title>\n"
            f"<script>(function(){{var m={table},h=location.hash.slice(1);"
            f"location.replace(m[h]||\"{to}\"+location.hash);}})();</script>\n"
            f"<meta http-equiv=\"refresh\" content=\"0; url={esc}\">\n"
            f"<link rel=\"canonical\" href=\"{esc}\">\n</head>\n<body>\n"
            f"<p>This page moved to <a href=\"{esc}\">{esc}</a>.</p>\n</body>\n</html>\n")


def load_redirects(root):
    return json.loads((Path(root) / REDIRECTS).read_text(encoding="utf-8"))


def write_stubs(stage, table):
    out = []
    for page, entry in sorted(table["stubs"].items()):
        (Path(stage) / page).write_text(stub_html(page, entry), encoding="utf-8")
        out.append(page)
    return out


class Ids(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        for k, v in attrs:
            if k == "id" and v:
                self.ids.add(v)


def check_stubs(stage, table):
    """Every stub exists, and every target (page and id) exists in the staged archive."""
    bad, cache = [], {}

    def ids(path):
        if path not in cache:
            p = Path(stage) / path
            cache[path] = Ids(p.read_text(encoding="utf-8")).ids if p.is_file() else None
        return cache[path]

    for page, entry in table["stubs"].items():
        if not (Path(stage) / page).is_file():
            bad.append(f"stub {page} missing")
        for frag, tgt in [("", entry["to"])] + sorted(entry.get("fragments", {}).items()):
            path, _, anchor = tgt.partition("#")
            got = ids(path)
            if got is None:
                bad.append(f"{page}#{frag} -> {tgt}: page missing")
            elif anchor and anchor not in got:
                bad.append(f"{page}#{frag} -> {tgt}: no id {anchor!r}")
    return bad


# heading and widget ids on the old pages that have no same-named id in the archive
ALIASES = {
    "builds-heading": "builds", "journal-heading": "journal", "illustration-heading": "illustration",
    "b2-heading": "build-2", "b6-heading": "build-6", "d1-heading": "dream-1", "d2-heading": "dream-2",
    "map-sec": "units", "map-heading": "units", "map": "units", "map-list": "units", "panel": "units",
    "bib-heading": "bib", "bib-q": "bib", "bib-count": "bib", "bib-none": "bib", "bib-list": "bib",
}


def derive_redirects(old_site, archive_root=ROOT):
    """Build the stub table from the old site (read only) and content/redirects.json (WP2's old -> new table)."""
    old_site, archive_root = Path(old_site), Path(archive_root)
    content = {r["from"]: r["to"] for r in json.loads((archive_root / "content/redirects.json").read_text(encoding="utf-8"))}
    pages = sorted(p.name for p in old_site.glob("*.html"))
    found = {p: set() for p in pages}
    for p in pages:
        found[p] |= Ids((old_site / p).read_text(encoding="utf-8")).ids
    link = re.compile(r"""(?<![\w/.-])([a-z]+\.html)#([A-Za-z][\w-]*)""")
    for f in sorted(old_site.glob("*.html")) + sorted(old_site.glob("*.js")):
        for page, frag in link.findall(f.read_text(encoding="utf-8", errors="replace")):
            if page in found:
                found[page].add(frag)
    for k in content:
        page, _, frag = k.partition("#")
        if page in found and frag:
            found[page].add(frag)
    archive_ids = {}

    def has(tgt):
        path, _, anchor = tgt.partition("#")
        if path not in archive_ids:
            f = archive_root / path
            archive_ids[path] = Ids(f.read_text(encoding="utf-8")).ids if f.is_file() else None
        return archive_ids[path] is not None and (not anchor or anchor in archive_ids[path])

    stubs, kept = {}, {}
    for p in pages:
        base = content.get(p)
        frags = {}
        for frag in sorted(found[p]):
            tgt = content.get(f"{p}#{frag}")
            if tgt is None and base:
                alias = ALIASES.get(frag, frag)
                tgt = f"{base}#{alias}" if has(f"{base}#{alias}") else base
            if tgt and f"{p}#{frag}" not in content and "#" not in tgt:
                continue  # an old widget id with no counterpart: the default (page + fragment as is) does the same
            if tgt:
                frags[frag] = tgt
        if p == "index.html":
            kept[p] = {"why": "the 3D landing page replaces the old home page at the same URL, so it gets no stub",
                       "fragments": {k: v for k, v in frags.items() if f"{p}#{k}" in content}}
            continue
        if base is None:
            raise ReleaseError(f"old page {p} has no entry in content/redirects.json")
        stubs[p] = {"to": base, "fragments": frags}
    return {
        "about": "Old Maze-site URLs on the school site -> archive pages (master 3.4). release.py writes one static stub per "
                 "entry in `stubs` at the old root URL: meta refresh + an inline script that maps location.hash through "
                 "`fragments` (unknown fragments are appended as they are) + a plain link (no JS: page kept, fragment dropped).",
        "derived_by": "python3 tools/release.py redirects --old-site <school clone at maze-prelaunch>",
        "source": "school repo um-lrc-hnr241/2026-fall-logan at 4366581 (read only)",
        "stubs": stubs,
        "not_stubbed": kept,
    }


# ---- 4/5. staging -------------------------------------------------------------------------------------------------
def _ignore(root_name):
    """Skip cruft everywhere, plus content/review/ (P3-02: the generated dialogue review page is a team-only draft, never published)."""
    base = shutil.ignore_patterns(".DS_Store", "__pycache__", "out")

    def ignore(d, names):
        skip = set(base(d, names))
        if root_name == "content" and Path(d).name == "content" and "review" in names:
            skip.add("review")
        return skip
    return ignore


def copy_into(src, dst, names):
    copied = []
    for n in names:
        s = Path(src) / n
        if not s.exists():
            continue
        d = Path(dst) / n
        if s.is_dir():
            shutil.copytree(s, d, dirs_exist_ok=True, ignore=_ignore(n))
        else:
            d.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(s, d)
        copied.append(n)
    return copied


# ---- own-JS minifier (P3-20): comments and whitespace only, no renaming ---------------------------------------------
_REGEX_AFTER_KW = {"return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else",
                   "yield", "await"}
_TIGHT = set("{}()[];,:=<>!&|*%^~")  # whitespace beside these is never needed (never touches + - / . ?)


def minify_js(src):
    """Strip comments and extra whitespace from ES-module source. Strings, template literals (with nested ${}), regex
    literals and line breaks (ASI) are preserved; identifiers are never renamed. Raises ValueError on an unterminated
    literal so the build fails instead of shipping broken code."""
    out, i, n = [], 0, len(src)
    stack = []        # brace depth markers for template ${ } nesting: each entry = open-brace count inside that ${
    last = ""         # last significant token kind/text: "" start, "id:<word>", "num", "punct:<c>", "str"
    pending_ws = False
    pending_nl = False

    def emit(tok, kind):
        nonlocal pending_ws, pending_nl, last
        if out:
            if pending_nl:
                out.append("\n")
            elif pending_ws:
                a, b = out[-1][-1], tok[0]
                if not (a in _TIGHT or b in _TIGHT):
                    out.append(" ")
        out.append(tok)
        pending_ws = pending_nl = False
        last = kind

    def regex_allowed():
        if last in ("", "str"):
            return last == ""
        if last.startswith("id:"):
            return last[3:] in _REGEX_AFTER_KW
        if last == "num":
            return False
        return last[6:] not in (")", "]")

    def template(i):
        """Scan template text from i (after the backtick or a closing }); -> (text, new_i, hit_expr)."""
        j = i
        while j < n:
            c = src[j]
            if c == "\\":
                j += 2
            elif c == "`":
                return src[i:j + 1], j + 1, False
            elif c == "$" and src[j + 1:j + 2] == "{":
                return src[i:j + 2], j + 2, True
            else:
                j += 1
        raise ValueError("unterminated template literal")

    while i < n:
        c = src[i]
        if c in " \t\r\f\v\u00a0\ufeff":
            pending_ws = True
            i += 1
        elif c == "\n":
            pending_nl = bool(out)
            i += 1
        elif c == "/" and src[i + 1:i + 2] == "/":
            j = src.find("\n", i)
            i = n if j < 0 else j
            pending_ws = True
        elif c == "/" and src[i + 1:i + 2] == "*":
            j = src.find("*/", i + 2)
            if j < 0:
                raise ValueError("unterminated block comment")
            if "\n" in src[i:j]:
                pending_nl = bool(out)
            pending_ws = True
            i = j + 2
        elif c in "\"'":
            j = i + 1
            while j < n and src[j] != c:
                if src[j] == "\\":
                    j += 2
                    continue
                if src[j] == "\n":
                    raise ValueError("newline in string literal")
                j += 1
            if j >= n:
                raise ValueError("unterminated string")
            emit(src[i:j + 1], "str")
            i = j + 1
        elif c == "`":
            text, i, expr = template(i + 1)
            emit("`" + text, "str")
            if expr:
                stack.append(0)
                last = "punct:{"
        elif c == "/" and regex_allowed():
            j, in_class = i + 1, False
            while j < n:
                d = src[j]
                if d == "\\":
                    j += 1
                elif d == "\n":
                    raise ValueError("newline in regex literal")
                elif d == "[":
                    in_class = True
                elif d == "]":
                    in_class = False
                elif d == "/" and not in_class:
                    break
                j += 1
            if j >= n:
                raise ValueError("unterminated regex")
            j += 1
            while j < n and (src[j].isalnum() or src[j] in "_$"):
                j += 1
            emit(src[i:j], "str")
            i = j
        elif c.isalpha() or c in "_$\\" or ord(c) > 127:
            j = i + 1
            while j < n and (src[j].isalnum() or src[j] in "_$\\" or ord(src[j]) > 127):
                j += 1
            emit(src[i:j], "id:" + src[i:j])
            i = j
        elif c.isdigit() or (c == "." and src[i + 1:i + 2].isdigit()):
            j = i + 1
            while j < n and (src[j].isalnum() or src[j] in "_." or (src[j] in "+-" and src[j - 1] in "eE" and not src[i:j].lower().startswith(("0x", "0b", "0o")))):
                j += 1
            emit(src[i:j], "num")
            i = j
        else:
            if c == "{" and stack:
                stack[-1] += 1
            elif c == "}" and stack:
                if stack[-1] == 0:
                    stack.pop()
                    text, i, expr = template(i + 1)
                    emit("}" + text, "str")
                    if expr:
                        stack.append(0)
                        last = "punct:{"
                    continue
                stack[-1] -= 1
            # keep + + / - - / ++ + apart: operators are emitted one char at a time, so a pending space between two of
            # them is preserved by emit() (+ - are not in _TIGHT); two adjacent chars with no space merge naturally.
            emit(c, "punct:" + c)
            i += 1
    if stack:
        raise ValueError("unterminated template expression")
    return "".join(out) + "\n"


def minify_tree(root):
    """Minify every own .js/.mjs under root/js in place (the output tree only). -> (files, bytes_before, bytes_after)."""
    n = before = after = 0
    for p in sorted((Path(root) / "js").rglob("*")):
        if p.suffix in (".js", ".mjs") and p.is_file():
            raw = p.read_text(encoding="utf-8")
            try:
                m = minify_js(raw)
            except ValueError as e:
                raise ReleaseError(f"minify {p}: {e}")
            p.write_text(m, encoding="utf-8")
            n, before, after = n + 1, before + len(raw.encode()), after + len(m.encode())
    return n, before, after


def build_stage(src, stage, target=None, pre=None):
    """-> (deleted_old_root_entries, stub_pages)."""
    deleted = []
    if target is not None:
        archive_ref(target, pre, stage)
        for e in sorted(os.listdir(stage)):
            if e in KEEP_OLD:
                continue
            p = Path(stage) / e
            shutil.rmtree(p) if p.is_dir() else p.unlink()
            deleted.append(e)
    else:
        Path(stage).mkdir(parents=True, exist_ok=False)
    copy_into(src, stage, RUNTIME + SOURCE)
    stubs = write_stubs(stage, load_redirects(src))
    assert_stage(stage, stubs)
    return deleted, stubs


def assert_stage(stage, stubs):
    """Staging holds only the runtime set, the source set and the redirect stubs (+ .nojekyll, README.md, .git)."""
    allowed = set(RUNTIME) | set(SOURCE) | set(stubs) | KEEP_OLD
    extra = sorted(set(os.listdir(stage)) - allowed)
    if extra:
        raise ReleaseError(f"staging holds entries outside runtime set + source set + stubs: {extra}")


def old_files(target, pre):
    r = run(["git", "-C", str(target), "ls-tree", "-r", "--name-only", pre])
    return [x for x in r.stdout.splitlines() if x]


def check_recoverable(target, pre, deleted):
    """Every old file under a deleted root entry is in PRE's tree (so the tag/bundle can restore it)."""
    missing = []
    for path in old_files(target, pre):
        if path.split("/")[0] in deleted:
            r = run(["git", "-C", str(target), "cat-file", "-e", f"{pre}:{path}"], check=False)
            if r.returncode != 0:
                missing.append(path)
    return missing


def tree_files(root):
    root = Path(root)
    out = {}
    if not root.is_dir():
        return out
    for f in root.rglob("*"):
        rel = f.relative_to(root)
        if rel.parts[0] == ".git" or not f.is_file() or f.name == ".DS_Store":
            continue
        out[rel.as_posix()] = f
    return out


def diff_summary(stage, target):
    a, b = tree_files(target) if target else {}, tree_files(stage)
    added = sorted(set(b) - set(a))
    deleted = sorted(set(a) - set(b))
    changed = sorted(p for p in set(a) & set(b) if a[p].read_bytes() != b[p].read_bytes())
    return {"added": added, "changed": changed, "deleted": deleted, "unchanged": len(set(a) & set(b)) - len(changed)}


def tops(paths):
    c = {}
    for p in paths:
        t = p.split("/")[0]
        c[t] = c.get(t, 0) + 1
    return ", ".join(f"{k} ({v})" for k, v in sorted(c.items())) or "none"


def diff_md(d, tag, target, pre, release_id):
    lines = [f"# Release diff: tag {tag} -> {target or '(no target: fresh tree)'}", "",
             f"- release id (D[:8]): {release_id}", f"- target PRE: {pre or '-'}",
             f"- added {len(d['added'])}, changed {len(d['changed'])}, deleted {len(d['deleted'])}, unchanged {d['unchanged']}",
             f"- added by top-level entry: {tops(d['added'])}", f"- deleted by top-level entry: {tops(d['deleted'])}", ""]
    for k in ("added", "changed", "deleted"):
        lines.append(f"## {k} ({len(d[k])})")
        lines += [f"- {p}" for p in d[k]] or ["- none"]
        lines.append("")
    return "\n".join(lines)


def apply_to_target(stage, target, deleted):
    """Copy the verified staging tree over the target clone. Touches only managed paths; .git is untouched."""
    target = Path(target)
    for e in deleted:
        p = target / e
        if p.is_dir():
            shutil.rmtree(p)
        elif p.exists():
            p.unlink()
    for e in sorted(os.listdir(stage)):
        if e == ".git":
            continue
        s, d = Path(stage) / e, target / e
        if s.is_dir():
            if d.exists():
                shutil.rmtree(d)
            shutil.copytree(s, d)
        else:
            shutil.copy2(s, d)


def cmd_build(a, log=print):
    repo = Path(a.repo).resolve()
    out = Path(a.out).resolve()
    if out.exists() and any(out.iterdir()):
        raise ReleaseError(f"--out {out} must be a new empty directory")
    if not a.no_account_guard:
        log(f"account guard: {account_guard(a.gh)}")
    else:
        log("account guard: skipped (--no-account-guard; local dry runs only)")
    src, stage = out / "src", out / "stage"
    log(f"1. clean tree: git archive {a.tag} -> {src}")
    archive_ref(repo, a.tag, src)
    log("2. validator, pipeline, stamp, checks in the clean tree")
    run_checks(src, log)
    target = Path(a.target).resolve() if a.target else None
    pre = None
    if target:
        if not (target / ".git").exists():
            raise ReleaseError(f"--target {target} is not a git checkout")
        pre = run(["git", "-C", str(target), "rev-parse", "--verify", f"{a.pre or 'HEAD'}^{{commit}}"]).stdout.strip()
        log(f"   target PRE = {pre}")
        if a.record_pre:
            run(["git", "-C", str(target), "tag", "-f", PRELAUNCH_TAG, pre])
            (out / "backups").mkdir(exist_ok=True)
            run(["git", "-C", str(target), "bundle", "create", str(out / "backups/school-prelaunch.bundle"), "--all"])
            log(f"   tagged {PRELAUNCH_TAG} at {pre} (local only) and wrote backups/school-prelaunch.bundle")
    log(f"3. staging -> {stage}")
    deleted, stubs = build_stage(src, stage, target, pre)
    log(f"   deleted old root entries ({len(deleted)}): {' '.join(deleted) or '-'}")
    log(f"   redirect stubs ({len(stubs)}): {' '.join(stubs)}")
    log("4. verify staging")
    problems = []
    if target:
        problems += [f"not recoverable from PRE: {p}" for p in check_recoverable(target, pre, deleted)]
    problems += check_stubs(stage, load_redirects(src))
    problems += leak_check(stage)
    r = run([sys.executable, "-I", str(src / "tools/stamp.py"), "--root", str(stage), "--check"], check=False)
    if r.returncode != 0:
        problems.append("stamp --check on staging: " + r.stdout.strip())
    if problems:
        raise ReleaseError("staging failed verification:\n  " + "\n  ".join(problems))
    release_id = json.loads((stage / "version.json").read_text())["release"]
    log(f"   ok: release {release_id}")
    d = diff_summary(stage, target)
    (out / "DIFF.md").write_text(diff_md(d, a.tag, target, pre, release_id), encoding="utf-8")
    log(f"5. diff vs target: added {len(d['added'])}, changed {len(d['changed'])}, deleted {len(d['deleted'])} "
        f"-> {out / 'DIFF.md'}")
    log(f"   local subpath test (run it yourself, it opens a browser): heavy python3 -P tests/run.py deploy --root {stage}")
    if target and a.apply:
        apply_to_target(stage, target, deleted)
        st = run(["git", "-C", str(target), "status", "--short"], check=False).stdout
        log("6. applied staging to the target. git status --short:\n" + (st or "(clean)"))
        log("   Next, by hand, after the pre-push check (school HEAD must still equal PRE):\n"
            f"     git -C {target} rev-parse HEAD   # must print {pre}\n"
            f"     git -C {target} add -A && git -C {target} commit -m \"Launch the Logan 3D town ({release_id})\"\n"
            f"     git -C {target} push origin HEAD   # Jonah's one-shot step; this script never pushes")
    elif target:
        log(f"   target untouched. Re-run with --apply to copy staging over {target}; nothing is pushed either way.")
    return {"out": out, "stage": stage, "release": release_id, "diff": d, "deleted": deleted, "stubs": stubs}


def main(argv=None):
    ap = argparse.ArgumentParser(description="Release tooling; never pushes.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build", help="build and verify a release tree from a git tag")
    b.add_argument("--tag", required=True, help="git tag (or any ref) of this repo to release")
    b.add_argument("--out", required=True, help="new empty directory for src/, stage/, DIFF.md")
    b.add_argument("--repo", default=str(ROOT), help="repo to archive the tag from (default: this repo)")
    b.add_argument("--target", help="target repo checkout (school clone or preview repo) to stage against and diff with")
    b.add_argument("--pre", help="target ref the staging tree starts from (default: target HEAD)")
    b.add_argument("--record-pre", action="store_true", help="tag maze-prelaunch at PRE (local) and bundle the target")
    b.add_argument("--apply", action="store_true", help="copy the verified staging tree over --target (no commit, no push)")
    b.add_argument("--gh", default="gh", help="gh binary for the account guard")
    b.add_argument("--no-account-guard", action="store_true", help="skip the guard (local dry runs and tests only)")
    r = sub.add_parser("redirects", help="re-derive tools/redirects.json from the old Maze site (read only)")
    r.add_argument("--old-site", required=True)
    r.add_argument("--archive", default=str(ROOT), help="root holding content/redirects.json and archive/")
    r.add_argument("--write", default=str(ROOT / REDIRECTS))
    lk = sub.add_parser("leaks", help="test-hook leak check on a tree")
    lk.add_argument("--root", default=str(ROOT))
    a = ap.parse_args(argv)
    try:
        if a.cmd == "build":
            cmd_build(a)
        elif a.cmd == "redirects":
            t = derive_redirects(a.old_site, a.archive)
            Path(a.write).write_text(json.dumps(t, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            n = sum(len(e["fragments"]) for e in t["stubs"].values())
            print(f"wrote {a.write}: {len(t['stubs'])} stubs, {n} fragments")
        else:
            bad = leak_check(a.root)
            print("\n".join(bad) or "leak check: ok")
            return 1 if bad else 0
    except ReleaseError as e:
        print(f"release: ABORT: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
