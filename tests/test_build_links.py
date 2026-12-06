#!/usr/bin/env python3
"""Build-link checker tests. Runs under pytest or directly: python3 tests/test_build_links.py
Real content used: Milton appears only in content/builds/jonah.md Build 5 (7 times), so
Milton -> Build 1 is rejected and Milton -> Build 5 passes; Hegel has 10+ mentions in
Build 3 papers, so Hegel -> Build 3 passes."""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import check_build_links as c  # noqa: E402

TH = json.load(open(os.path.join(ROOT, "content", "dialogue", "thinkers.src.json")))


def test_milton_build1_rejected():
    err = c.check_link("milton", "build-1", TH)
    assert err and "build-1" in err and "milton" in err


def test_hegel_build3_passes():
    assert c.check_link("hegel", "build-3", TH) is None


def test_milton_build5_passes():
    assert c.check_link("milton", "build-5", TH) is None


def test_unknown_thinker_and_non_build():
    assert c.check_link("nobody", "build-3", TH)
    assert c.check_link("milton", "host-ian", TH) is None


def run_compiler(path):
    return subprocess.run([sys.executable, os.path.join(ROOT, "tools", "build_dialogue.py"), "--check", path],
                          capture_output=True, text=True)


def test_bad_fixtures_rejected():
    for name, needle in (("dlg_bad_graph.dlg", "no such node"), ("dlg_bad_content.dlg", "exam")):
        r = run_compiler(os.path.join(ROOT, "tests", "fixtures", name))
        assert r.returncode == 1, name
        assert needle in r.stderr, (name, r.stderr)


if __name__ == "__main__":
    fails = 0
    for k, v in sorted(globals().items()):
        if k.startswith("test_"):
            try:
                v(); print("ok  ", k)
            except AssertionError as e:
                fails += 1; print("FAIL", k, e)
    sys.exit(1 if fails else 0)
