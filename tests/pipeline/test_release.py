"""WP16a release tests: tools/release.py (clean tree from a tag, staging, leak check, diff, never pushes),
tools/redirects.json (old Maze URLs -> archive) and tests/audit_release.py (P2-08 illusion allow-list, K20 size).

Run: python3 -m unittest discover -s tests/pipeline -p "test_release.py" -v      (light; no browser, no network)
Optional: LOGAN_MAZE_SITE=<old site checkout> also re-derives tools/redirects.json from the old site and compares.
"""

import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import ROOT, find_maze_src  # noqa: E402

sys.path.insert(0, str(ROOT / "tools"))
RELEASE = ROOT / "tools" / "release.py"
AUDIT = ROOT / "tests" / "audit_release.py"
REDIRECTS = ROOT / "tools" / "redirects.json"
RUNTIME = ["index.html", ".nojekyll", "js", "data", "archive", "vendor", "assets"]
GIT = shutil.which("git")
OLD_PAGES = ["aaron.html", "cornerstone.html", "dreams.html", "ian.html", "jonah.html", "kaylee.html", "neve.html",
             "noah.html", "team.html"]  # master 3.4 / plan 09 Decision 5
# every distinct old link in the Maze's cornerstone.js and page navs (read from the school repo at 4366581)
OLD_LINKS = ["team.html#build-2", "team.html#build-6", "cornerstone.html#bib", "neve.html#build-1", "neve.html#build-3",
             "neve.html#build-4", "neve.html#build-5", "kaylee.html#build-1", "kaylee.html#build-3", "kaylee.html#build-4",
             "kaylee.html#build-5", "jonah.html#build-1", "jonah.html#build-3", "jonah.html#build-4", "jonah.html#build-5",
             "ian.html#build-1", "ian.html#build-3", "ian.html#build-4"] + OLD_PAGES


def release_mod():
    import release
    return release


def git(*args, cwd):
    r = subprocess.run([GIT, *args], cwd=str(cwd), capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stdout + r.stderr)
    return r.stdout


def init_repo(d):
    git("init", "-q", "-b", "main", cwd=d)
    git("config", "user.name", "Test", cwd=d)
    git("config", "user.email", "test@example.invalid", cwd=d)
    git("config", "commit.gpgsign", "false", cwd=d)
    git("config", "core.hooksPath", "/dev/null", cwd=d)
    git("add", "-A", cwd=d)
    git("commit", "-q", "-m", "init", cwd=d)


def copy_runtime(extra=()):
    d = Path(tempfile.mkdtemp(prefix="rel-rt-"))
    for n in list(RUNTIME) + list(extra):
        s = ROOT / n
        if s.is_dir():
            shutil.copytree(s, d / n, ignore=shutil.ignore_patterns(".DS_Store", "__pycache__", "out"))
        elif s.is_file():
            shutil.copy2(s, d / n)
    return d


def source_repo():
    """A git repo holding this checkout's files (tracked + new, not ignored), tagged rel-test."""
    d = Path(tempfile.mkdtemp(prefix="rel-src-"))
    files = git("ls-files", "-co", "--exclude-standard", "-z", cwd=ROOT).split("\0")
    for f in files:
        if not f or f == ".owned-files" or not (ROOT / f).is_file():
            continue
        (d / f).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / f, d / f)
    init_repo(d)
    git("tag", "rel-test", cwd=d)
    return d


def target_repo():
    """A fake school clone holding a Maze-like root (the old set)."""
    d = Path(tempfile.mkdtemp(prefix="rel-tgt-"))
    for n, body in {".gitignore": "x\n", ".nojekyll": "", "README.md": "old\n", "aaron.html": "<p>old</p>\n",
                    "team.html": "<p>old</p>\n", "index.html": "<p>maze</p>\n", "maze.js": "1\n", "fx.js": "2\n",
                    "images/a.jpg": "jpg", "builds/README.md": "b\n"}.items():
        (d / n).parent.mkdir(parents=True, exist_ok=True)
        (d / n).write_text(body)
    init_repo(d)
    return d


def shim_env(tmp):
    """PATH with a git wrapper that logs every call, so the tests can prove release.py never pushes."""
    b = Path(tmp) / "bin"
    b.mkdir()
    log = Path(tmp) / "git-calls.log"
    (b / "git").write_text(f'#!/bin/sh\necho "$*" >> "{log}"\nexec "{GIT}" "$@"\n')
    (b / "git").chmod(0o755)
    gh = b / "gh-ok"
    gh.write_text("#!/bin/sh\necho joherm96\n")
    gh.chmod(0o755)
    bad = b / "gh-bad"
    bad.write_text("#!/bin/sh\necho joherman96\n")
    bad.chmod(0o755)
    env = dict(os.environ, PATH=f"{b}{os.pathsep}{os.environ.get('PATH', '')}")
    return env, log, gh, bad


def run_release(env, *args):
    return subprocess.run([sys.executable, "-I", str(RELEASE), *args], capture_output=True, text=True, env=env)


def audit(root):
    r = subprocess.run([sys.executable, "-I", str(AUDIT), "--root", str(root), "--json"], capture_output=True, text=True)
    rows = json.loads(r.stdout[:r.stdout.rindex("]") + 1])
    return r.returncode, {x["check"]: x for x in rows}


# ---- release.py end to end ---------------------------------------------------------------------------------------
class ReleaseBuildTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        assert RELEASE.is_file(), "tools/release.py does not exist"
        cls.tmp = Path(tempfile.mkdtemp(prefix="rel-"))
        cls.src = source_repo()
        cls.tgt = target_repo()
        cls.tgt_head = git("rev-parse", "HEAD", cwd=cls.tgt).strip()
        cls.env, cls.log, cls.gh_ok, cls.gh_bad = shim_env(cls.tmp)
        cls.out = cls.tmp / "out"
        cls.r = run_release(cls.env, "build", "--repo", str(cls.src), "--tag", "rel-test", "--out", str(cls.out),
                            "--target", str(cls.tgt), "--gh", str(cls.gh_ok))
        cls.stage = cls.out / "stage"

    @classmethod
    def tearDownClass(cls):
        for d in (cls.tmp, cls.src, cls.tgt):
            shutil.rmtree(d, ignore_errors=True)

    def test_build_succeeds(self):
        self.assertEqual(self.r.returncode, 0, self.r.stdout + self.r.stderr)
        self.assertIn("account guard: joherm96", self.r.stdout)

    def test_clean_tree_is_the_tag(self):
        self.assertTrue((self.out / "src/tools/stamp.py").is_file())
        self.assertFalse((self.out / "src/.owned-files").exists())
        self.assertFalse((self.out / "src/.git").exists())

    def test_staging_holds_runtime_source_and_stubs_only(self):
        names = set(os.listdir(self.stage))
        rel = release_mod()
        self.assertLessEqual(names, set(rel.RUNTIME) | set(rel.SOURCE) | set(OLD_PAGES) | rel.KEEP_OLD)
        for n in ("index.html", ".nojekyll", "version.json", "js", "data", "archive", "vendor", "assets", "content",
                  "tools", "tests", "README.md"):
            self.assertIn(n, names)
        for old in ("maze.js", "fx.js", "images", "builds", ".gitignore"):
            self.assertNotIn(old, names - {".gitignore"} if old == ".gitignore" else names)
        self.assertEqual((self.stage / "README.md").read_text(), (ROOT / "README.md").read_text(), "README rewritten")
        for p in OLD_PAGES:
            self.assertIn('http-equiv="refresh"', (self.stage / p).read_text())

    def test_old_maze_files_never_ship(self):
        self.assertFalse((self.stage / "maze.js").exists())
        self.assertFalse((self.stage / "fx.js").exists())
        self.assertNotIn("<p>maze</p>", (self.stage / "index.html").read_text())

    def test_staging_is_stamped_and_passes_checks(self):
        r = subprocess.run([sys.executable, "-I", str(ROOT / "tools/stamp.py"), "--root", str(self.stage), "--check"],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn("modulepreload", (self.stage / "index.html").read_text())
        rc, rows = audit(self.stage)
        self.assertEqual(rc, 0, rows)
        self.assertEqual(release_mod().leak_check(self.stage), [])

    def test_diff_summary_against_target(self):
        md = (self.out / "DIFF.md").read_text()
        self.assertIn("## deleted", md)
        for p in ("- maze.js", "- fx.js", "- images/a.jpg"):
            self.assertIn(p, md.split("## deleted")[1])
        self.assertIn("- js/main.js", md.split("## added")[1].split("## changed")[0])
        self.assertIn("- aaron.html", md.split("## changed")[1].split("## deleted")[0])
        self.assertIn(self.tgt_head, md)

    def test_never_pushes_and_target_untouched(self):
        calls = self.log.read_text().splitlines()
        self.assertTrue(calls, "git shim saw no calls")
        self.assertFalse([c for c in calls if re.search(r"(^|\s)(push|commit|remote|fetch)(\s|$)", c)], calls)
        self.assertEqual(git("status", "--porcelain", cwd=self.tgt), "")
        self.assertEqual(git("rev-parse", "HEAD", cwd=self.tgt).strip(), self.tgt_head)
        self.assertEqual(git("tag", cwd=self.tgt).strip(), "", "no tag without --record-pre")

    def test_apply_copies_without_commit_or_push(self):
        tgt = target_repo()
        self.addCleanup(shutil.rmtree, tgt, ignore_errors=True)
        head = git("rev-parse", "HEAD", cwd=tgt).strip()
        out = self.tmp / "out-apply"
        r = run_release(self.env, "build", "--repo", str(self.src), "--tag", "rel-test", "--out", str(out),
                        "--target", str(tgt), "--apply", "--record-pre", "--gh", str(self.gh_ok))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(git("rev-parse", "HEAD", cwd=tgt).strip(), head, "no commit")
        self.assertIn(" D maze.js", git("status", "--porcelain", cwd=tgt))
        self.assertTrue((tgt / "js/main.js").is_file())
        self.assertTrue((tgt / ".git").is_dir())
        self.assertEqual(git("rev-parse", "maze-prelaunch", cwd=tgt).strip(), head)
        self.assertTrue((out / "backups/school-prelaunch.bundle").is_file())
        self.assertIn("never pushes", r.stdout)
        calls = self.log.read_text().splitlines()
        self.assertFalse([c for c in calls if re.search(r"(^|\s)push(\s|$)", c)], calls)

    def test_account_guard_aborts_on_other_account(self):
        out = self.tmp / "out-guard"
        r = run_release(self.env, "build", "--repo", str(self.src), "--tag", "rel-test", "--out", str(out),
                        "--gh", str(self.gh_bad))
        self.assertEqual(r.returncode, 1)
        self.assertIn("joherman96", r.stderr)
        self.assertFalse((out / "stage").exists())

    def test_missing_tag_aborts(self):
        out = self.tmp / "out-notag"
        r = run_release(self.env, "build", "--repo", str(self.src), "--tag", "no-such-tag", "--out", str(out),
                        "--no-account-guard")
        self.assertEqual(r.returncode, 1)
        self.assertFalse((out / "stage").exists())


class GuardAndStageUnitTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="rel-u-"))
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.env, self.log, self.gh_ok, self.gh_bad = shim_env(self.tmp)

    def test_account_guard(self):
        rel = release_mod()
        self.assertEqual(rel.account_guard(str(self.gh_ok)), "joherm96")
        with self.assertRaises(rel.ReleaseError):
            rel.account_guard(str(self.gh_bad))
        with self.assertRaises(rel.ReleaseError):
            rel.account_guard(str(self.tmp / "no-such-gh"))

    def test_assert_stage_rejects_extra_entries(self):
        rel = release_mod()
        (self.tmp / "s").mkdir()
        for n in ("index.html", "aaron.html", "README.md"):
            (self.tmp / "s" / n).write_text("x")
        rel.assert_stage(self.tmp / "s", ["aaron.html"])
        (self.tmp / "s" / "maze.js").write_text("x")
        with self.assertRaises(rel.ReleaseError):
            rel.assert_stage(self.tmp / "s", ["aaron.html"])


# ---- test-hook leak check ----------------------------------------------------------------------------------------
class LeakCheckTests(unittest.TestCase):
    def setUp(self):
        self.d = copy_runtime()
        self.addCleanup(shutil.rmtree, self.d, ignore_errors=True)
        self.rel = release_mod()

    def test_repo_runtime_is_clean(self):
        self.assertEqual(self.rel.leak_check(self.d), [])

    def test_test_flag_link_is_caught(self):
        p = self.d / "archive/index.html"
        p.write_text(p.read_text().replace("</body>", '<a href="../index.html?test=1">x</a></body>'))
        self.assertTrue(any("test=1" in b for b in self.rel.leak_check(self.d)))

    def test_ungated_global_is_caught_gated_is_not(self):
        (self.d / "js/extra.js").write_text("export const a = 1;\nwindow.__debug = () => 1;\n")
        self.assertTrue(any("js/extra.js" in b for b in self.rel.leak_check(self.d)))
        (self.d / "js/extra.js").write_text("export const a = 1;\nif (flags.test) {\n  window.__debug = () => 1;\n}\n")
        self.assertEqual(self.rel.leak_check(self.d), [])

    def test_hooks_gate_removed_is_caught(self):
        p = self.d / "js/hooks.js"
        p.write_text(re.sub(r"if\s*\(\s*!\s*flags\.obs\s*\)\s*return", "void 0", p.read_text()))
        self.assertTrue(any("js/hooks.js" in b for b in self.rel.leak_check(self.d)))

    def test_test_files_in_runtime_are_caught(self):
        (self.d / "js/tests").mkdir()
        (self.d / "js/tests/x.test.mjs").write_text("x")
        (self.d / "js/debug.js").write_text("export function f() {\n  debugger;\n}\n")
        bad = self.rel.leak_check(self.d)
        self.assertTrue(any("x.test.mjs" in b for b in bad))
        self.assertTrue(any("debugger" in b for b in bad))


# ---- redirects -----------------------------------------------------------------------------------------------------
class RedirectTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.t = json.loads(REDIRECTS.read_text(encoding="utf-8"))
        cls.rel = release_mod()

    def test_one_stub_per_old_root_page(self):
        self.assertEqual(sorted(self.t["stubs"]), OLD_PAGES)
        self.assertIn("index.html", self.t["not_stubbed"])

    def test_every_target_exists_in_the_archive(self):
        self.assertEqual([b for b in self.rel.check_stubs(ROOT, self.t) if not b.startswith("stub ")], [])

    def test_agrees_with_the_pipeline_table(self):
        for r in json.loads((ROOT / "content/redirects.json").read_text(encoding="utf-8")):
            page, _, frag = r["from"].partition("#")
            if page == "index.html":
                self.assertEqual(self.t["not_stubbed"]["index.html"]["fragments"][frag], r["to"])
            elif frag:
                self.assertEqual(self.t["stubs"][page]["fragments"][frag], r["to"], r["from"])
            else:
                self.assertEqual(self.t["stubs"][page]["to"], r["to"])

    def resolve_js(self, page, hash_):
        html = self.rel.stub_html(page, self.t["stubs"][page])
        script = re.search(r"<script>(.*?)</script>", html, re.S).group(1)
        prog = ("var out=null;var location={hash:%s,replace:function(u){out=u;}};%s;process.stdout.write(out);"
                % (json.dumps(hash_), script))
        return subprocess.run(["node", "-e", prog], capture_output=True, text=True, check=True).stdout

    def test_old_links_resolve_with_and_without_js(self):
        for link in OLD_LINKS:
            page, _, frag = link.partition("#")
            entry = self.t["stubs"][page]
            html = self.rel.stub_html(page, entry)
            # no JS: meta refresh and the plain link keep the page (the fragment is dropped)
            self.assertIn(f'content="0; url={entry["to"]}"', html)
            self.assertIn(f'<a href="{entry["to"]}">', html)
            got = self.resolve_js(page, "#" + frag if frag else "")
            want = entry["fragments"].get(frag, entry["to"] + ("#" + frag if frag else "")) if frag else entry["to"]
            self.assertEqual(got, want, link)
            path, _, anchor = got.partition("#")
            self.assertTrue((ROOT / path).is_file(), got)
        self.assertEqual(self.resolve_js("neve.html", "#build-5"), "archive/members/neve.html#build-5")
        self.assertEqual(self.resolve_js("ian.html", "#build-2"), "archive/team.html#build-2")
        self.assertEqual(self.resolve_js("team.html", "#nope"), "archive/team.html#nope")

    def test_rederive_from_old_site_matches(self):
        old = os.environ.get("LOGAN_MAZE_SITE") or find_maze_src()
        if not old or not (Path(old) / "cornerstone.js").is_file():
            self.skipTest("old Maze site not found (set LOGAN_MAZE_SITE)")
        self.assertEqual(self.rel.derive_redirects(old, ROOT), self.t)


# ---- audit_release.py ----------------------------------------------------------------------------------------------
class AuditTests(unittest.TestCase):
    def setUp(self):
        self.assertTrue(AUDIT.is_file(), "tests/audit_release.py does not exist")
        self.d = copy_runtime(extra=("README.md",))
        self.addCleanup(shutil.rmtree, self.d, ignore_errors=True)

    def town(self, fn):
        p = self.d / "data/town.json"
        t = json.loads(p.read_text())
        fn(t)
        p.write_text(json.dumps(t))

    def assert_fails(self, check):
        rc, rows = audit(self.d)
        self.assertEqual(rc, 1, rows)
        self.assertFalse(rows[check]["ok"], rows[check])
        return rows

    def test_clean_tree_passes(self):
        rc, rows = audit(self.d)
        self.assertEqual(rc, 0, rows)
        self.assertEqual(set(rows), {"illusion", "dialogue", "media", "external", "secrets", "attribution", "size"})

    def test_delos_label_fails_park_names_pass(self):  # P2-08 fixture
        self.town(lambda t: t.setdefault("crowd", {}).setdefault("figures", []).extend(
            [{"id": "dolores", "name": "Dolores"}, {"id": "mib", "name": "Man in Black"}]))
        self.assertEqual(audit(self.d)[0], 0)
        self.town(lambda t: t["crowd"]["figures"].append({"id": "tech-1", "label": "delos technician"}))
        self.assertIn("delos", self.assert_fails("illusion")["illusion"]["detail"].lower())

    def test_non_park_figure_and_lab_kind_fail(self):
        self.town(lambda t: t.setdefault("crowd", {}).setdefault("figures", []).append({"id": "x", "name": "Bernard"}))
        self.assert_fails("illusion")
        self.town(lambda t: (t.pop("crowd"), t["props"].append({"type": "lab", "pos": [0, 0]})))
        self.assert_fails("illusion")
        self.town(lambda t: (t["props"].pop(), t["places"][0].__setitem__("label", "Mesa Hub")))
        self.assert_fails("illusion")

    def test_banned_name_in_js_string_fails(self):
        (self.d / "js/x.js").write_text('// Ford in a comment is fine\nexport const s = "Welcome to Delos";\n')
        self.assert_fails("illusion")

    def test_dialogue_fails(self):
        p = self.d / "archive/team.html"
        p.write_text(p.read_text().replace("</body>", "<p>These violent delights have violent ends.</p></body>"))
        self.assert_fails("dialogue")

    def test_media_rules(self):
        (self.d / "assets/audio/other-track.mp3").write_bytes(b"ID3")
        self.assert_fails("media")
        (self.d / "assets/audio/other-track.mp3").unlink()
        (self.d / "assets/hbo-logo.png").write_bytes(b"\x89PNG")
        self.assert_fails("media")

    def test_external_asset_fails_outbound_link_ok(self):
        p = self.d / "archive/index.html"
        base = p.read_text()
        p.write_text(base.replace("</body>", '<a href="https://example.org/paper">paper</a></body>'))
        self.assertEqual(audit(self.d)[0], 0)
        p.write_text(base.replace("</head>", '<script src="https://cdn.example.org/x.js"></script></head>'))
        self.assert_fails("external")
        p.write_text(base)
        (self.d / "archive/archive.css").write_text("@import url(https://fonts.example.org/a.css);\n")
        self.assert_fails("external")

    def test_secrets_fail(self):
        tok = "gh" + "p_" + "A1b2C3d4" * 5
        (self.d / "js/cfg.js").write_text(f'export const t = "{tok}";\n')
        self.assert_fails("secrets")
        (self.d / "js/cfg.js").unlink()
        (self.d / ".env").write_text("X=1\n")
        self.assert_fails("secrets")

    def test_ai_attribution_fails(self):
        line = "Co-Authored-By: " + "Cla" + "ude <noreply@" + "anthropic.com>"
        (self.d / "README.md").write_text("notes\n\n" + line + "\n")
        self.assert_fails("attribution")

    def test_own_js_gzip_budget(self):
        (self.d / "js/big.js").write_text("export const b = '" + base64.b64encode(os.urandom(110000)).decode() + "';\n")
        rows = self.assert_fails("size")
        self.assertIn("K20", rows["size"]["detail"])


if __name__ == "__main__":
    unittest.main()
