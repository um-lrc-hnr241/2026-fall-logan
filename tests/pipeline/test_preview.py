"""Preview build tests: tools/preview.py (stamped gh-pages tree, keeps ?test=1 hooks, never pushes).

Run: python3 -P -m unittest discover -s tests/pipeline -p "test_preview.py" -v      (light; no browser, no network)
"""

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
from helpers import ROOT  # noqa: E402

sys.path.insert(0, str(ROOT / "tools"))
import stamp  # noqa: E402

PREVIEW = ROOT / "tools" / "preview.py"
GIT = shutil.which("git")
VQ = re.compile(r"\?v=([0-9a-f]{8})$")
LOCAL_SRC = re.compile(r'<(script|link)\b[^>]*?\b(?:src|href)="([^"]+)"')


def preview_mod():
    import preview
    return preview


def git(*args, cwd):
    r = subprocess.run([GIT, *args], cwd=str(cwd), capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stdout + r.stderr)
    return r.stdout.strip()


def is_local(url):
    return not re.match(r"^(?:[a-z]+:|//|#|data:)", url)


def strip_comments(js):
    js = re.sub(r"/\*.*?\*/", "", js, flags=re.S)
    return re.sub(r"(?m)(^|\s)//.*$", r"\1", js)


@unittest.skipUnless(GIT, "git not found")
class PreviewBuild(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not PREVIEW.is_file():
            raise AssertionError("tools/preview.py is missing")
        cls.tmp = Path(tempfile.mkdtemp(prefix="pv-test-"))
        cls.out = cls.tmp / "site"
        cls.sha = git("rev-parse", "HEAD", cwd=ROOT)
        cls.log = []
        cls.res = preview_mod().cmd_build(cls.out, ref="HEAD", repo=ROOT, log=cls.log.append)
        idx = (cls.out / "index.html").read_text(encoding="utf-8")
        cls.index = idx
        m = re.search(r'<script type="importmap">(.*?)</script>', idx, re.S)
        cls.imap = json.loads(m.group(1))["imports"] if m else {}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def h8(self, rel):
        return stamp.h8((self.out / rel).read_bytes())

    def test_tree_is_runtime_set_plus_nojekyll(self):
        self.assertTrue((self.out / ".nojekyll").is_file())
        extra = set(os.listdir(self.out)) - set(stamp.RUNTIME)
        self.assertEqual(extra, set(), "only the runtime set is published")
        for n in ("content", "tools", "tests", "FEATURES.json", "package.json"):
            self.assertFalse((self.out / n).exists(), n)

    def test_stamp_matches_sha(self):
        ver = json.loads((self.out / "version.json").read_text())
        self.assertEqual(ver["source_commit"], self.sha)
        self.assertEqual(self.res["sha"], self.sha)
        self.assertEqual(ver["release"], stamp.digest(self.out)[:8])
        self.assertIn(f'"{ver["release"]}"', (self.out / "js/version.js").read_text())
        self.assertEqual(stamp.stale(self.out, stamp.plan(self.out, source_commit=self.sha)), [],
                         "stamp --check must pass on the published tree")

    def test_index_scripts_and_links_carry_v(self):
        seen = 0
        for tag, url in LOCAL_SRC.findall(self.index):
            if not is_local(url):
                continue
            path, _, q = url.partition("?")
            m = VQ.search("?" + q) if q else None
            self.assertIsNotNone(m, f"<{tag}> {url} has no ?v=")
            rel = os.path.normpath(path).replace(os.sep, "/")
            self.assertEqual(m.group(1), self.h8(rel), f"{url}: stale ?v=")
            seen += 1
        self.assertGreater(seen, 5)
        self.assertIn('rel="modulepreload" href="./js/main.js?v=', self.index)
        self.assertNotIn('<script type="module" src="js/main.js"', self.index)

    def test_every_own_import_maps_to_a_v_url(self):
        """Each own import in js/**/*.js (static and dynamic) resolves through the import map to path?v=<hash8>."""
        checked = 0
        for f in sorted((self.out / "js").rglob("*.js")):
            rel = f.relative_to(self.out).as_posix()
            text = strip_comments(f.read_text(encoding="utf-8"))
            specs = stamp.IMPORT_RE.findall(text) + stamp.DYN_IMPORT_RE.findall(text)
            for spec in specs:
                tgt = stamp.resolve(spec, rel)
                if tgt is None:
                    continue
                key = spec if spec in self.imap and not spec.startswith(".") else f"./{tgt}"
                self.assertIn(key, self.imap, f"{rel}: import {spec!r} is not in the import map")
                self.assertEqual(self.imap[key], f"./{tgt}?v={self.h8(tgt)}", f"{rel}: import {spec!r}")
                checked += 1
        self.assertGreater(checked, 20)
        self.assertTrue(self.imap["three"].startswith("./vendor/three/three.module.js?v="))

    def test_archive_pages_stamped(self):
        pages = sorted((self.out / "archive").rglob("*.html"))
        self.assertTrue(pages)
        for p in pages:
            for tag, url in LOCAL_SRC.findall(p.read_text(encoding="utf-8")):
                path = url.split("#")[0]
                if is_local(url) and path.endswith((".css", ".js")):
                    self.assertRegex(path, r"\?v=[0-9a-f]{8}$", f"{p.relative_to(self.out)}: {url}")

    def test_test_hooks_kept(self):
        hooks = (self.out / "js/hooks.js").read_text(encoding="utf-8")
        self.assertIn('"__logan"', hooks)
        self.assertRegex(hooks, r"if\s*\(\s*!\s*flags\.obs\s*\)\s*return", "hooks stay gated behind ?obs=1/?test=1")
        self.assertIn("installHooks", (self.out / "js/main.js").read_text(encoding="utf-8"))
        self.assertIn("./js/hooks.js", self.imap)
        self.assertTrue(any("leak check: skipped" in m for m in self.log), self.log)

    def test_release_leak_check_untouched(self):
        import release
        self.assertEqual(release.leak_check.__name__, "leak_check", "preview must restore release.leak_check")

    def test_out_must_be_empty(self):
        with self.assertRaises(preview_mod().PreviewError):
            preview_mod().cmd_build(self.out, ref="HEAD", repo=ROOT, log=lambda m: None)

    def test_publish_commits_gh_pages_without_touching_main(self):
        repo = self.tmp / "repo"
        repo.mkdir()
        git("init", "-q", "-b", "main", cwd=repo)
        for k, v in (("user.name", "Test"), ("user.email", "test@example.invalid"), ("commit.gpgsign", "false"),
                     ("core.hooksPath", "/dev/null")):
            git("config", k, v, cwd=repo)
        (repo / "keep.txt").write_text("main\n")
        git("add", "-A", cwd=repo)
        git("commit", "-q", "-m", "init", cwd=repo)
        (repo / "dirty.txt").write_text("untracked\n")
        head = git("rev-parse", "HEAD", cwd=repo)
        logs = []
        pv = preview_mod()
        r1 = pv.cmd_publish(self.out, repo=repo, guard=False, log=logs.append)
        self.assertIsNone(r1["parent"], "first publish is an orphan commit")
        files = git("ls-tree", "-r", "--name-only", "gh-pages", cwd=repo).splitlines()
        self.assertIn("index.html", files)
        self.assertIn(".nojekyll", files)
        self.assertIn("version.json", files)
        self.assertNotIn("keep.txt", files)
        self.assertEqual(git("show", "gh-pages:index.html", cwd=repo), self.index.rstrip("\n"))
        self.assertEqual(git("rev-parse", "HEAD", cwd=repo), head)
        self.assertEqual(git("symbolic-ref", "HEAD", cwd=repo), "refs/heads/main")
        self.assertEqual(git("status", "--porcelain", cwd=repo), "?? dirty.txt", "main's tree and index untouched")
        self.assertIn(self.sha[:12], git("log", "-1", "--format=%s", "gh-pages", cwd=repo))
        out = "\n".join(logs)
        self.assertIn("push origin gh-pages", out)
        self.assertIn("source[branch]=gh-pages", out)
        self.assertEqual(git("ls-remote", ".", cwd=repo).count("gh-pages"), 1)
        # same tree again: no new commit; a changed tree: fast-forward on top
        r2 = pv.cmd_publish(self.out, repo=repo, guard=False, log=logs.append)
        self.assertEqual(r2["commit"], r1["commit"])
        changed = self.tmp / "site2"
        shutil.copytree(self.out, changed)
        (changed / "data" / "extra.txt").write_text("x\n")
        with self.assertRaises(pv.PreviewError, msg="a stale stamp is refused"):
            pv.cmd_publish(changed, repo=repo, guard=False, log=logs.append)
        (changed / "data" / "extra.txt").unlink()
        (changed / "robots.txt").write_text("User-agent: *\n")  # outside the stamped runtime set
        r3 = pv.cmd_publish(changed, repo=repo, guard=False, log=logs.append)
        self.assertEqual(r3["parent"], r1["commit"])
        self.assertEqual(git("rev-parse", "gh-pages", cwd=repo), r3["commit"])

    def test_publish_account_guard(self):
        fake = self.tmp / "fakegh"
        fake.write_text("#!/bin/sh\necho joherman96\n")
        fake.chmod(0o755)
        import release
        with self.assertRaises(release.ReleaseError):
            preview_mod().cmd_publish(self.out, repo=self.tmp, gh=str(fake), log=lambda m: None)

    def test_cli_never_pushes(self):
        src = PREVIEW.read_text(encoding="utf-8")
        code = "\n".join(l for l in src.splitlines() if not l.lstrip().startswith(("#", "f\"", "\"")))
        self.assertNotRegex(code, r"""["']push["']""")
        self.assertNotRegex(code, r"""-X["', ]+PUT""")


if __name__ == "__main__":
    unittest.main()
