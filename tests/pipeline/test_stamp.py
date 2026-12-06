"""WP16a stamp tests (phase-1 master 3.4 stamp tests, plan 09 test 1, p2-REVIEW item 7 modulepreload list).

Run: python3 -m unittest discover -s tests/pipeline -p "test_stamp.py" -v      (light; no browser)
Each test stamps a throwaway copy of the runtime set, never the repo.
"""

import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STAMP = ROOT / "tools" / "stamp.py"
RUNTIME = ["index.html", ".nojekyll", "js", "data", "archive", "vendor", "assets"]


def copy_runtime():
    d = Path(tempfile.mkdtemp(prefix="stamp-"))
    for n in RUNTIME:
        s = ROOT / n
        if s.is_dir():
            shutil.copytree(s, d / n, ignore=shutil.ignore_patterns(".DS_Store"))
        elif s.is_file():
            shutil.copy2(s, d / n)
    for n in ("js/version.js", "version.json"):  # start unstamped, like the repo
        (d / n).unlink(missing_ok=True)
    return d


def stamp(d, *args):
    return subprocess.run([sys.executable, "-I", str(STAMP), "--root", str(d), *args], capture_output=True, text=True)


def snapshot(d):
    return {p.relative_to(d).as_posix(): p.read_bytes() for p in sorted(Path(d).rglob("*")) if p.is_file()}


def import_map(d):
    t = (Path(d) / "index.html").read_text(encoding="utf-8")
    m = re.search(r'<script type="importmap">\s*(\{.*?\})\s*</script>', t, re.S)
    return json.loads(m.group(1))["imports"]


def h8(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()[:8]


def load_stamp():
    sys.path.insert(0, str(ROOT / "tools"))
    import stamp as s  # noqa: E402
    return s


class StampTests(unittest.TestCase):
    def setUp(self):
        self.assertTrue(STAMP.is_file(), "tools/stamp.py does not exist")
        self.d = copy_runtime()
        self.addCleanup(shutil.rmtree, self.d, ignore_errors=True)

    def test_check_fails_unstamped_and_passes_after_stamp(self):
        self.assertEqual(stamp(self.d, "--check").returncode, 1)
        r = stamp(self.d, "--source-commit", "abc")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        r = stamp(self.d, "--check")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_two_runs_byte_identical(self):
        stamp(self.d, "--source-commit", "abc")
        first = snapshot(self.d)
        stamp(self.d, "--source-commit", "abc")
        self.assertEqual(first, snapshot(self.d))
        # and two separate copies stamped with the same inputs give the same bytes
        s = load_stamp()
        other = copy_runtime()
        self.addCleanup(shutil.rmtree, other, ignore_errors=True)
        a = s.plan(other, "abc", "2026-12-04T00:00:00Z")
        b = s.plan(copy_runtime(), "abc", "2026-12-04T00:00:00Z")
        self.assertEqual(a, b)

    def test_edited_module_flips_its_hash_only(self):
        stamp(self.d, "--source-commit", "abc")
        before = import_map(self.d)
        with open(self.d / "js/bus.js", "a", encoding="utf-8") as f:
            f.write("\n// edited\n")
        self.assertEqual(stamp(self.d, "--check").returncode, 1, "--check must notice an edited module")
        stamp(self.d, "--source-commit", "abc")
        after = import_map(self.d)
        self.assertNotEqual(before["./js/bus.js"], after["./js/bus.js"])
        self.assertEqual(after["./js/bus.js"], f"./js/bus.js?v={h8(self.d / 'js/bus.js')}")
        for k in ("./js/store.js", "./js/world/town.js", "three"):
            self.assertEqual(before[k], after[k], k)
        self.assertNotEqual(before["./js/version.js"], after["./js/version.js"], "D must change with the module")

    def test_content_only_update_changes_D_not_module_hashes(self):
        s = load_stamp()
        stamp(self.d, "--source-commit", "abc")
        d0, before = s.digest(self.d), import_map(self.d)
        town = self.d / "data/town.json"
        town.write_text(town.read_text(encoding="utf-8") + "\n", encoding="utf-8")
        stamp(self.d, "--source-commit", "abc")
        self.assertNotEqual(d0, s.digest(self.d))
        after = import_map(self.d)
        changed = {k for k in before if before[k] != after[k]}
        self.assertEqual(changed, {"./js/version.js"})
        rel = json.loads((self.d / "version.json").read_text())["release"]
        self.assertEqual(rel, s.digest(self.d)[:8])
        self.assertIn(f'"{rel}"', (self.d / "js/version.js").read_text())

    def test_digest_ignores_its_own_stamps(self):
        s = load_stamp()
        d0 = s.digest(self.d)
        stamp(self.d, "--source-commit", "abc")
        self.assertEqual(d0, s.digest(self.d))
        v = json.loads((self.d / "version.json").read_text())
        self.assertEqual(v["release"], d0[:8])
        self.assertEqual(set(v), {"release", "source_commit", "built"})
        self.assertRegex((self.d / "js/version.js").read_text(), r'export const VERSION = "%s";' % d0[:8])

    def test_built_preserved_when_D_unchanged_and_other_commit_still_checks(self):
        stamp(self.d, "--source-commit", "abc")
        v1 = (self.d / "version.json").read_text()
        r = stamp(self.d, "--source-commit", "def")  # same bytes deployed from a different repo commit
        self.assertEqual(r.returncode, 0)
        self.assertEqual(v1, (self.d / "version.json").read_text())
        self.assertEqual(stamp(self.d, "--check", "--source-commit", "zzz").returncode, 0)

    def test_one_block_with_import_map_and_modulepreload_list(self):
        stamp(self.d, "--source-commit", "abc")
        t = (self.d / "index.html").read_text(encoding="utf-8")
        self.assertEqual(t.count("<!-- importmap:start"), 1)
        self.assertEqual(t.count("<!-- importmap:end -->"), 1)
        self.assertEqual(t.count('type="importmap"'), 1)
        block = t[t.index("<!-- importmap:start"):t.index("<!-- importmap:end -->")]
        self.assertIn('type="importmap"', block)
        pre = re.findall(r'<link rel="modulepreload" href="([^"]+)">', t)
        self.assertEqual(len(pre), len(re.findall(r"modulepreload", block)), "preloads live in the block only")
        for want in ("./js/main.js", "./js/app.js", "./js/world/town.js", "./vendor/three/three.module.js", "./vendor/three/three.core.js"):
            self.assertTrue(any(p.startswith(want + "?v=") for p in pre), want)
        self.assertEqual(len(pre), len(set(pre)))
        imap = import_map(self.d)
        for p in pre:
            self.assertIn(p, imap.values(), p)
        self.assertNotIn("./js/perf/gate.js?v=" + h8(self.d / "js/perf/gate.js"), pre, "gate.js is a classic script")
        # the map comes before any module script, and the preloads come after the map
        self.assertLess(t.index('type="importmap"'), t.index('type="module"'))
        self.assertLess(t.index('type="importmap"'), t.index("modulepreload"))
        self.assertIn(f'src="js/main.js?v={h8(self.d / "js/main.js")}"', t)
        self.assertIn(f'src="js/perf/gate.js?v={h8(self.d / "js/perf/gate.js")}"', t)

    def test_every_static_import_resolves_through_the_map(self):
        stamp(self.d, "--source-commit", "abc")
        imap = import_map(self.d)
        s = load_stamp()
        for f in sorted((self.d / "js").rglob("*.js")):
            rel = f.relative_to(self.d).as_posix()
            for spec in s.IMPORT_RE.findall(f.read_text(encoding="utf-8")):
                if spec.startswith("."):
                    tgt = s.resolve(spec, rel)
                    self.assertIn("./" + tgt, imap, f"{rel} imports {spec}")
                    self.assertEqual(imap["./" + tgt], f"./{tgt}?v={h8(self.d / tgt)}")
                else:
                    self.assertIn(spec, imap, f"{rel} imports bare {spec}")

    def test_archive_pages_stamped_recursively(self):
        stamp(self.d, "--source-commit", "abc")
        pages = sorted((self.d / "archive").rglob("*.html"))
        self.assertTrue(any(p.parent.name == "members" for p in pages))
        n = 0
        for p in pages:
            t = p.read_text(encoding="utf-8")
            for tag, ref in re.findall(r'<(link|script)\b[^>]*?\b(?:href|src)="([^"#:]+)"', t):
                path, _, q = ref.partition("?")
                tgt = (p.parent / path).resolve()
                if tgt.is_file():
                    self.assertEqual(q, f"v={h8(tgt)}", f"{p.name}: {ref}")
                    n += 1
        self.assertGreater(n, 10)


if __name__ == "__main__":
    unittest.main()
