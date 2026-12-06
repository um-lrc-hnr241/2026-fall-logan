"""Self-check of the harness: every implemented test must FAIL on a deliberately broken copy (temp dir) and PASS on
an unbroken control copy. `python3 -P tests/run.py selftest`. Exit 0 only if every control passes and every mutant fails
(and fails for a reason that mentions the planted defect, not for an unrelated one)."""
import importlib.util
import re
import shutil
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
TESTS = HERE.parent
ROOT = TESTS.parent
sys.path.insert(0, str(TESTS))
import lib  # noqa: E402
import run as runner  # noqa: E402

SRC = ROOT
COPY = ["index.html", "data", "archive", "js", "vendor", "assets", "content", "tools", "package.json"]


def load(name):
    return runner.load_module(runner.E2E[name])


def mk(stub=True):
    d = Path(tempfile.mkdtemp(prefix="logan-selftest-"))
    for n in COPY:
        s = SRC / n
        if s.is_dir():
            shutil.copytree(s, d / n, ignore=shutil.ignore_patterns("__pycache__"))
        elif s.is_file():
            shutil.copy2(s, d / n)
    if stub and not (d / "archive" / "manifest.json").exists():
        (d / "archive" / "manifest.json").write_text("[]")  # keeps the (known, separate) manifest 404 out of the control
    return d


def sub(path, old, new, count=1, regex=False):
    s = path.read_text(encoding="utf-8")
    n = len(re.findall(old, s)) if regex else s.count(old)
    assert n >= 1, f"selftest setup: {old!r} not found in {path.name}"
    s = re.sub(old, new, s, count=count) if regex else s.replace(old, new, count)
    path.write_text(s, encoding="utf-8")


def drop_nth_p(path, article_id, n):
    """Delete the n-th <p ...>...</p> inside the element with this id (my own simple text surgery)."""
    s = path.read_text(encoding="utf-8")
    i = s.index(f'id="{article_id}"')
    ps = [m for m in re.finditer(r"<p [^>]*>.*?</p>\n?", s[i:], re.S)]
    m = ps[n]
    path.write_text(s[:i + m.start()] + s[i + m.end():], encoding="utf-8")


def cases():
    A = lambda d, *p: d.joinpath("archive", *p)
    S = lambda d, *p: d.joinpath(*p)
    t19 = [
        ("omit one paragraph of Ian's Build 3 (member page)", lambda d: drop_nth_p(A(d, "members", "ian.html"), "build-3", 2), "block missing"),
        ("omit last paragraph of Neve's Build 4 (build page)", lambda d: drop_nth_p(A(d, "builds", "build-4.html"), "neve", 5), "block missing"),
        ("alter one word of a Kaylee paragraph", lambda d: sub(A(d, "members", "kaylee.html"), "Hegel", "Hegal", 1), "block missing"),
        ("missing paper: Neve's Build 4 article removed from build-4.html", lambda d: sub(A(d, "builds", "build-4.html"), r'(?s)<article class="paper" id="neve">.*?</article>', "", regex=True), "container #neve missing"),
        ("drop a journal paragraph (Noah)", lambda d: drop_nth_p(A(d, "members", "noah.html"), "journal-continuity-of-identity", 0), "journal noah"),
        ("drop a team Build 6 paragraph", lambda d: drop_nth_p(A(d, "team.html"), "build-6", 6), "block missing"),
        ("drop the pull quote of team Build 2", lambda d: sub(A(d, "team.html"), r'(?s)<blockquote class="team-text pull"[^>]*>.*?</blockquote>', "", count=1, regex=True), "block missing"),
        ("DeepDream header image removed from team.html", lambda d: sub(A(d, "team.html"), r'(?s)<figure class="plate header-plate".*?</figure>', "", regex=True), "DeepDream"),
        ("a paragraph that mentions the passage moved out of order", lambda d: _swap(A(d, "members", "jonah.html")), "out of order"),
    ]
    t06 = [
        ("broken link (file missing)", lambda d: sub(A(d, "members", "ian.html"), 'href="../team.html"', 'href="../teamm.html"'), "HTTP 404"),
        ("broken anchor", lambda d: sub(A(d, "members", "ian.html"), 'href="../team.html#build-2"', 'href="../team.html#build-9"'), "anchor #build-9"),
        ("case mismatch link (Team.html)", lambda d: sub(A(d, "members", "ian.html"), 'href="../team.html"', 'href="../Team.html"'), "HTTP 404"),
        ("image file deleted", lambda d: A(d, "images", "deepdream.jpg").unlink(), "HTTP 404"),
        ("paper text injected by JavaScript only", lambda d: _js_only(A(d, "members", "ian.html")), "[JS off]"),
        ("journal text injected by JavaScript only", lambda d: _js_only(A(d, "members", "noah.html"), journal=True), "[JS off]"),
    ]
    t03 = [
        ("church status flipped to open with no text", lambda d: _town(d, "build-8", "status", "open"), "build-8: status"),
        ("build-1 status flipped to coming", lambda d: _town(d, "build-1", "status", "coming"), "build-1: status"),
        ("Noah's host removed", lambda d: _town_del(d, "host-noah"), "host-noah"),
        ("church moved off center", lambda d: _town(d, "build-8", "pos", [12, 12]), "church"),
        ("papers[] of build-4 loses a member", lambda d: _town(d, "build-4", "papers", None, drop_first=True), "papers[]"),
        ("href to a missing file", lambda d: _town(d, "build-3", "href", "archive/builds/build-33.html"), "file exists"),
        ("build 7 text appears in content/ but status stays coming", lambda d: _add_build7(d), "build-7: status"),
    ]
    t01 = [
        ("console error on boot", lambda d: S(d, "js", "main.js").write_text(S(d, "js", "main.js").read_text() + "\nconsole.error('boom');\n"), "console errors"),
        ("404 for a script the landing loads", lambda d: sub(S(d, "index.html"), '<script type="module" src="js/main.js"></script>', '<script type="module" src="js/main.js"></script><script src="js/nope.js"></script>'), "404"),
        ("obs=1 leaks a mutator (hooks no longer read-only)", lambda d: sub(S(d, "js", "hooks.js"), "if (flags.test) {", "if (flags.test || flags.obs) {"), "read-only"),
    ]
    t02 = [
        ("skip link display:none", lambda d: sub(S(d, "index.html"), "</style>", "#skip{display:none}</style>"), "visible"),
        ("a full-screen overlay covers the skip link", lambda d: sub(S(d, "index.html"), '<div id="bar"', '<div style="position:fixed;inset:0;z-index:5000;background:transparent"></div><div id="bar"'), "unobstructed"),
        ("skip link points at a missing page", lambda d: sub(S(d, "index.html"), 'id="skip" data-skip href="archive/index.html"', 'id="skip" data-skip href="archive/nope.html"'), "archive/index.html"),
        ("a button precedes the skip link in tab order", lambda d: sub(S(d, "index.html"), '<header id="landing">', '<button id="pre">x</button><header id="landing">'), "first Tab stop"),
        ("skip link pushed off screen", lambda d: sub(S(d, "index.html"), "</style>", "#skip{position:fixed;left:-900px}</style>"), "inside the viewport"),
        ("skip link removed from static HTML (JS-built later)", lambda d: sub(S(d, "index.html"), r'(?s)<a id="skip".*?</a>', "", regex=True), "skip link"),
    ]
    t11 = [
        ("gate.js stops routing", lambda d: sub(S(d, "js", "perf", "gate.js"), 'if (why) w.location.replace', 'if (false) w.location.replace'), "not routed to the archive"),
        ("gate.js ignores force3d", lambda d: sub(S(d, "js", "perf", "gate.js"), 'if (q.get("force3d") !== "1") {', 'if (true) {'), "force3d"),
        ("gate.js stops detecting low memory", lambda d: sub(S(d, "js", "perf", "gate.js"), "else if (caps.lowMem) why = \"lowmem\";", ""), "lowmem"),
        ("gate.js routes phones to a missing page", lambda d: sub(S(d, "js", "perf", "gate.js"), '"archive/index.html?why="', '"archive/gone.html?why="'), "ends on archive/index.html"),
    ]
    return [("T19", t19), ("T06", t06), ("T03", t03), ("T01", t01), ("T02", t02), ("T11", t11)]


def _swap(path):
    s = path.read_text(encoding="utf-8")
    i = s.index('id="build-3"')
    ps = [m for m in re.finditer(r"<p [^>]*>.*?</p>\n", s[i:], re.S)]
    a, b = ps[1], ps[2]
    seg = s[i + a.start():i + b.end()]
    new = s[i + b.start():i + b.end()] + s[i + a.start():i + a.end()]
    path.write_text(s[:i + a.start()] + new + s[i + b.end():], encoding="utf-8")


def _js_only(path, journal=False):
    s = path.read_text(encoding="utf-8")
    start = s.index('id="journal-' if journal else 'id="build-1"')
    m = re.search(r'<p class="team-text" data-src="[^"]*">(.*?)</p>', s[start:], re.S)
    txt = m.group(1).replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ")
    inj = f"<p id=\"jsonly\"></p><script>document.getElementById('jsonly').innerHTML='{txt}'</script>"
    path.write_text(s[:start + m.start()] + inj + s[start + m.end():], encoding="utf-8")


def _town(d, pid, key, val, drop_first=False):
    import json
    f = d / "data" / "town.json"
    t = json.loads(f.read_text())
    for p in t["places"]:
        if p["id"] == pid:
            if drop_first:
                p["papers"] = p["papers"][1:]
            else:
                p[key] = val
    f.write_text(json.dumps(t))


def _town_del(d, pid):
    import json
    f = d / "data" / "town.json"
    t = json.loads(f.read_text())
    t["places"] = [p for p in t["places"] if p["id"] != pid]
    f.write_text(json.dumps(t))


def _add_build7(d):
    f = d / "content" / "builds" / "ian.md"
    f.write_text(f.read_text() + "\n## Build 7\ndue: Dec 11\nabout: Individual · test\n\nA real paragraph of Build 7.\n")


def _manifest(d, fn):
    import json
    f = d / "archive" / "manifest.json"
    m = json.loads(f.read_text())
    f.write_text(json.dumps(fn(m)))


def main(src=None):
    global SRC
    SRC = Path(src) if src else ROOT
    results, ok_all = [], True
    allc = cases()
    if (SRC / "archive" / "manifest.json").is_file():
        mf = [
            ("manifest entry for a paper dropped", lambda d: _manifest(d, lambda m: m[1:]), "manifest covers every inventory paper"),
            ("manifest first_hash wrong", lambda d: _manifest(d, lambda m: [dict(m[0], first_hash="0" * 64)] + m[1:]), "first_hash"),
            ("manifest url points at a missing page", lambda d: _manifest(d, lambda m: [dict(m[0], url="archive/builds/build-99.html#ian")] + m[1:]), "manifest url exists"),
        ]
        allc = [(t, ms + mf if t == "T19" else ms) for t, ms in allc]
    for tid, mutants in allc:
        mod = load(tid)
        # control: unbroken copy must pass
        d = mk(stub=tid != "T19")
        try:
            with lib.Site(d) as site:
                c = mod.run(SimpleNamespace(base=site.base, root=str(d), playwright=runner.playwright))
            good = c.passed
            results.append((tid, "control (unbroken copy)", "PASS" if good else "FAIL", "" if good else c.failures[:2]))
            ok_all &= good
            print(f"{tid} | {results[-1][1]} | {results[-1][2]} | {results[-1][3]}", flush=True)
        finally:
            shutil.rmtree(d, ignore_errors=True)
        for name, mutate, expect in mutants:
            d = mk(stub=tid != "T19")
            try:
                mutate(d)
                with lib.Site(d) as site:
                    c = mod.run(SimpleNamespace(base=site.base, root=str(d), playwright=runner.playwright))
                caught = not c.passed
                reason = next((m for m in c.failures if expect.lower() in m.lower()), None)
                good = caught and reason is not None
                results.append((tid, name, "FAILS as it should" if good else ("failed for another reason" if caught else "NOT CAUGHT (test passed on broken copy)"), (reason or (c.failures[:1] or [""])[0])[:150]))
                ok_all &= good
            except Exception as e:
                results.append((tid, name, "SETUP/RUN ERROR", repr(e)[:150]))
                ok_all = False
            finally:
                shutil.rmtree(d, ignore_errors=True)
            print(f"{results[-1][0]} | {results[-1][1]} | {results[-1][2]} | {results[-1][3]}", flush=True)
    print("\nselftest:", "ALL CONTROLS PASS, ALL MUTANTS CAUGHT" if ok_all else "PROBLEMS (see above)")
    return 0 if ok_all else 1


if __name__ == "__main__":
    sys.exit(main())
