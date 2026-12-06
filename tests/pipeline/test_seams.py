"""P3-02: tools/stamp.py gives lazy (dynamic-import) modules a low-priority modulepreload; tools/release.py leaves content/review/ out."""
import re
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import release  # noqa: E402
import stamp  # noqa: E402


def tree(root: Path):
    (root / "js").mkdir()
    (root / "js/main.js").write_text('import "./a.js";\nconst l = () => import("./lazy.js");\n')
    (root / "js/a.js").write_text("export const a = 1;\n")
    (root / "js/lazy.js").write_text('import "./lazy-dep.js";\nexport const z = 1;\n')
    (root / "js/lazy-dep.js").write_text("export const d = 1;\n")
    (root / "js/orphan.js").write_text("export const o = 1;\n")
    (root / "index.html").write_text("<html><head><!-- importmap --></head><body></body></html>\n")


class LazyPreload(unittest.TestCase):
    def test_lazy_modules_get_low_priority_preloads_and_static_ones_do_not(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            tree(root)
            out = stamp.plan(root)["index.html"]
            static = re.findall(r'<link rel="modulepreload" href="\./([^?"]+)\?v=[0-9a-f]{8}">', out)
            lazy = re.findall(r'<link rel="modulepreload" href="\./([^?"]+)\?v=[0-9a-f]{8}" fetchpriority="low">', out)
            self.assertEqual(static, ["js/main.js", "js/a.js"])
            self.assertEqual(lazy, ["js/lazy.js", "js/lazy-dep.js"])
            self.assertNotIn("orphan.js\"", "".join(re.findall(r"modulepreload[^>]*", out)))

    def test_no_dynamic_imports_means_no_lazy_links(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            tree(root)
            (root / "js/main.js").write_text('import "./a.js";\n')
            self.assertNotIn("fetchpriority", stamp.plan(root)["index.html"])

    def test_repo_today_has_no_lazy_links(self):
        self.assertNotIn("fetchpriority", stamp.plan(ROOT)["index.html"])


class ReleaseExcludesReview(unittest.TestCase):
    def test_content_review_is_not_copied_but_other_content_is(self):
        with tempfile.TemporaryDirectory() as s, tempfile.TemporaryDirectory() as t:
            src, dst = Path(s), Path(t)
            (src / "content/review").mkdir(parents=True)
            (src / "content/review/dialogue-script.html").write_text("draft")
            (src / "content/dialogue/src").mkdir(parents=True)
            (src / "content/dialogue/src/a.dlg").write_text("x")
            (src / "content/redirects.json").write_text("[]")
            (src / "tools").mkdir()
            (src / "tools/review").mkdir()
            (src / "tools/review/keep.txt").write_text("k")
            release.copy_into(src, dst, ["content", "tools"])
            self.assertFalse((dst / "content/review").exists())
            self.assertTrue((dst / "content/dialogue/src/a.dlg").is_file())
            self.assertTrue((dst / "content/redirects.json").is_file())
            self.assertTrue((dst / "tools/review/keep.txt").is_file(), "only content/review is excluded")


if __name__ == "__main__":
    unittest.main()
