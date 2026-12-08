#!/usr/bin/env python3
"""Logan-3D test runner (master 3.5).   python3 -P tests/run.py quick|full|deploy|selftest [--base URL] [--root DIR] [--only T01,T03]

Suite membership is explicit (SUITES below, from master 3.5). Each required entry resolves to: an implemented test
module (tests/e2e/*.py, run in-process), a source-check command, or MISSING. Entries deregistered by the cut list are
reported CUT. Exit code is nonzero if any test FAILs, is MISSING or is SKIPPED; CUT never fails the run.
Local runs serve --root (default: this repo) under /team-logan-3d/; --base tests an already-served URL (deploy).
Writes tests/out/<stamp>/report.json and report.md (gitignored)."""
import argparse
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import lib  # noqa: E402

# ---- registry -------------------------------------------------------------------------------------------------
# Browser/e2e tests: id -> (module file, needs_site).  Source checks: id -> argv (run in ROOT), plus the file that must exist.
E2E = {
    "T01": "t01_boot", "T02": "t02_skip", "T03": "t03_town", "T06": "t06_links", "T11": "t11_fallbacks", "T19": "t19_fidelity",
    "T04": "t04_places", "T05": "t05_two_click", "T07": "t07_no_invented", "T08": "t08_walks", "T09": "t09_collisions",
    "T10": "t10_budget", "T12": "t12_visual", "T13": "t13_state", "T14r": "t14r_audio", "T14s": "t14s_audio_stub",
    "T15": "t15_keys", "T16": "t16_build7", "T17": "t17_transfer", "T18": "t18_live", "T20": "t20_visual_proofs",
    "T31": "t31_reader_maze",
    "T32": "t32_biome",
    "T36": "t36_map",
    "T38": "t38_polish",
    "T37": "t37_glitch",
    "T39": "t39_boot_guard",
}
SOURCE = {
    "src:unit-contract (npm test)": (["npm", "test", "--silent"], "package.json"),
    "src:validator": ([sys.executable, "-I", "tools/validate_town.py", "data/town.json", "--hrefs", "."], "tools/validate_town.py"),
    "src:collide unit": (["node", "--import", "./tests/contract/register.mjs", "--test", "tests/unit/collide.test.mjs"], "tests/unit/collide.test.mjs"),
    "src:style/palette fixtures": (["node", "--import", "./tests/contract/register.mjs", "--test", "tests/unit/style.test.mjs"], "tests/unit/style.test.mjs"),
    "src:halt train physics": (["node", "--import", "./tests/contract/register.mjs", "--test", "tests/unit/halt-train-physics.test.mjs"], "tests/unit/halt-train-physics.test.mjs"),
    "src:build phases": ([sys.executable, "-P", "-m", "unittest", "discover", "-s", "tests/pipeline", "-p", "test_build_phases.py"], "tests/pipeline/test_build_phases.py"),
    "src:stamp --check": ([sys.executable, "-I", "tools/stamp.py", "--check"], "tools/stamp.py"),
    # T30 is a standalone script (it exits the process), so it runs as a subprocess.
    "T30": ([sys.executable, "-P", "tests/e2e/t30_controls.py"], "tests/e2e/t30_controls.py"),
    # T33 (p2-02 C1 crowd) is standalone too: all three tiers; its renders go to a temp dir, not progress/.
    "T40": ([sys.executable, "-P", "tests/e2e/t40_jump.py", tempfile.gettempdir()], "tests/e2e/t40_jump.py"),
    "T42": ([sys.executable, "-P", "tests/e2e/t42_names.py", tempfile.gettempdir()], "tests/e2e/t42_names.py"),
    "T43": ([sys.executable, "-P", "tests/e2e/t43_visual.py", tempfile.gettempdir()], "tests/e2e/t43_visual.py"),
    "T44": ([sys.executable, "-P", "tests/e2e/t44_landing_far.py", tempfile.gettempdir()], "tests/e2e/t44_landing_far.py"),
    "T45": ([sys.executable, "-P", "tests/e2e/t45_help.py", tempfile.gettempdir()], "tests/e2e/t45_help.py"),
    "T46": ([sys.executable, "-P", "tests/e2e/t46_dialogue.py", tempfile.gettempdir()], "tests/e2e/t46_dialogue.py"),
    "T47": ([sys.executable, "-P", "tests/e2e/t47_cast.py", tempfile.gettempdir()], "tests/e2e/t47_cast.py"),
    "T50": ([sys.executable, "-P", "tests/e2e/t50_landmarks.py", tempfile.gettempdir()], "tests/e2e/t50_landmarks.py"),
    "T51": ([sys.executable, "-P", "tests/e2e/t51_train.py", tempfile.gettempdir()], "tests/e2e/t51_train.py"),
    "T53": ([sys.executable, "-P", "tests/e2e/t53_talk_keys.py", tempfile.gettempdir()], "tests/e2e/t53_talk_keys.py"),
    "T48": ([sys.executable, "-P", "tests/e2e/t48_openworld.py", tempfile.gettempdir()], "tests/e2e/t48_openworld.py"),
    "T52": ([sys.executable, "-P", "tests/e2e/t52_places.py", tempfile.gettempdir()], "tests/e2e/t52_places.py"),
    "T55": ([sys.executable, "-P", "tests/e2e/t55_ride.py", tempfile.gettempdir()], "tests/e2e/t55_ride.py"),
    "T56": ([sys.executable, "-P", "tests/e2e/t56_solids.py", tempfile.gettempdir()], "tests/e2e/t56_solids.py"),
    "T57": ([sys.executable, "-P", "tests/e2e/t57_region_map.py", tempfile.gettempdir()], "tests/e2e/t57_region_map.py"),
    "T54": ([sys.executable, "-P", "tests/e2e/t54_train_hunt.py", tempfile.gettempdir()], "tests/e2e/t54_train_hunt.py"),
    "T58": ([sys.executable, "-P", "tests/e2e/t58_places2.py", tempfile.gettempdir()], "tests/e2e/t58_places2.py"),
    "T59": ([sys.executable, "-P", "tests/e2e/t59_cast27.py", tempfile.gettempdir()], "tests/e2e/t59_cast27.py"),
    "T61": ([sys.executable, "-P", "tests/e2e/t61_locations.py", tempfile.gettempdir()], "tests/e2e/t61_locations.py"),
    "T62": ([sys.executable, "-P", "tests/e2e/t62_tags.py", tempfile.gettempdir()], "tests/e2e/t62_tags.py"),
    "T63": ([sys.executable, "-P", "tests/e2e/t63_mobile.py", tempfile.gettempdir()], "tests/e2e/t63_mobile.py"),
    "T64": ([sys.executable, "-P", "tests/e2e/t64_reader_desktop.py", tempfile.gettempdir()], "tests/e2e/t64_reader_desktop.py"),
    "T65": ([sys.executable, "-P", "tests/e2e/t65_map_mobile.py", tempfile.gettempdir()], "tests/e2e/t65_map_mobile.py"),
    "T66": ([sys.executable, "-P", "tests/e2e/t66_music_archive.py", tempfile.gettempdir()], "tests/e2e/t66_music_archive.py"),
    "T67": ([sys.executable, "-P", "tests/e2e/t67_station.py", tempfile.gettempdir()], "tests/e2e/t67_station.py"),
    "T68": ([sys.executable, "-P", "tests/e2e/t68_entry.py", tempfile.gettempdir()], "tests/e2e/t68_entry.py"),
    "T69": ([sys.executable, "-P", "tests/e2e/t69_fresh_visit.py", tempfile.gettempdir()], "tests/e2e/t69_fresh_visit.py"),
    "T72": ([sys.executable, "-P", "tests/e2e/t72_cameo_talk.py", str(ROOT / "tests/out/t72")], "tests/e2e/t72_cameo_talk.py"),
    "T73": ([sys.executable, "-P", "tests/e2e/t73_archive_back.py", str(ROOT / "tests/out/t73")], "tests/e2e/t73_archive_back.py"),
    "T74": ([sys.executable, "-P", "tests/e2e/t74_member_intro.py", str(ROOT / "tests/out/t74")], "tests/e2e/t74_member_intro.py"),
    "T70": ([sys.executable, "-P", "tests/e2e/t70_egg_return.py", tempfile.gettempdir()], "tests/e2e/t70_egg_return.py"),
    "T71": ([sys.executable, "-P", "tests/e2e/t71_arrivals.py", tempfile.gettempdir()], "tests/e2e/t71_arrivals.py"),
    "T33": ([sys.executable, "-P", "tests/e2e/t33_crowd.py", os.path.join(tempfile.gettempdir(), "logan-t33"), "low,medium,high"], "tests/e2e/t33_crowd.py"),
    "src:audit_release": ([sys.executable, "-I", "tests/audit_release.py"], "tests/audit_release.py"),
}
# stamp --check runs on the staged release tree (tools/release.py), not on the dev repo, which is never stamped.
QUICK = ["T01", "T02", "T03", "T05", "T06", "T07", "T11", "T13", "T14s", "T15", "T19", "T31", "T32", "T36", "T38", "T37", "T39"] + [k for k in SOURCE if k != "src:stamp --check"]
FULL_EXTRA = ["T04", "T08", "T09", "T10", "T12", "T14r", "T16", "T17", "T20"]
SUITES = {"quick": QUICK, "full": QUICK + FULL_EXTRA, "deploy": ["T18", "T01", "T02", "T05", "T06", "T11"]}
# deregistered by master cut list item 2 (reported CUT, never MISSING). T12 is also only registered when baselines exist.
CUT = {"T12": "cut list 2: T12 visual regression (baselines not built)"}
# tests that need the repo checkout (content/, tools/), not just a served site; skipped for --base
NEEDS_ROOT = {"T03", "T19", "T39"}


@contextmanager
def playwright():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        yield p


def load_module(name):
    f = HERE / "e2e" / f"{name}.py"
    if not f.is_file():
        return None
    spec = importlib.util.spec_from_file_location(f"e2e_{name}", f)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def run_one(tid, ctx, root):
    """-> (status, detail) with status in PASS FAIL MISSING CUT SKIPPED"""
    if tid in CUT:
        return "CUT", CUT[tid]
    t0 = time.time()
    if tid in SOURCE:
        argv, need = SOURCE[tid]
        if not (root / need).is_file():
            return "MISSING", f"{need} does not exist yet"
        r = subprocess.run(argv, cwd=str(root), capture_output=True, text=True)
        out = (r.stdout + r.stderr).strip().splitlines()
        return ("PASS" if r.returncode == 0 else "FAIL"), f"{' '.join(argv[-3:])} exit {r.returncode} ({time.time() - t0:.0f}s) {out[-1] if out else ''}"[:240]
    mod = load_module(E2E[tid])
    if mod is None:
        return "MISSING", f"tests/e2e/{E2E[tid]}.py not written yet"
    if (tid in NEEDS_ROOT or ctx.base is None) and not ctx.root:
        return "SKIPPED", "needs a repo checkout (--root), not --base"
    try:
        c = mod.run(ctx)
    except Exception as e:  # a crashing test is a failing test
        import traceback
        return "FAIL", "exception: " + "".join(traceback.format_exception_only(type(e), e)).strip()[:300]
    print(c.summary(), flush=True)
    for n in c.notes:
        print("    note", n)
    detail = f"{len(c.rows) - len(c.failures)}/{len(c.rows)} checks ({time.time() - t0:.0f}s)"
    if c.partial:
        detail += "; PARTIAL: " + " | ".join(c.partial)
    return ("PASS" if c.passed else "FAIL"), detail


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument("suite", choices=["quick", "full", "deploy", "selftest"])
    ap.add_argument("--base", help="test an already-served URL (ends with /), e.g. https://joherm96.github.io/team-logan-3d/")
    ap.add_argument("--root", default=str(ROOT), help="repo/site root to serve and to read content/ from")
    ap.add_argument("--only", help="comma list of ids to run (still reported against the suite)")
    a = ap.parse_args(argv)
    if a.suite == "selftest":
        sys.path.insert(0, str(HERE / "e2e"))
        import selftest
        return selftest.main(a.root)
    root = Path(a.root).resolve()
    ids = SUITES[a.suite]
    if a.only:
        want = set(a.only.split(","))
        ids = [i for i in ids if i in want]
    stamp = time.strftime("%Y%m%d-%H%M")
    out = HERE / "out" / stamp
    out.mkdir(parents=True, exist_ok=True)
    results = {}

    def go(ctx):
        for tid in ids:
            print(f"--- {tid}", flush=True)
            results[tid] = run_one(tid, ctx, root)
            print(f"=> {tid}: {results[tid][0]} {results[tid][1]}", flush=True)

    if a.base:
        base = a.base if a.base.endswith("/") else a.base + "/"
        go(SimpleNamespace(base=base, root=None, playwright=playwright))
    else:
        with lib.Site(root) as site:
            go(SimpleNamespace(base=site.base, root=str(root), playwright=playwright))
    bad = {k: v for k, v in results.items() if v[0] in ("FAIL", "MISSING", "SKIPPED")}
    rows = ["| test | status | detail |", "|---|---|---|"] + [f"| {k} | {v[0]} | {v[1]} |" for k, v in results.items()]
    (out / "report.json").write_text(json.dumps({k: {"status": v[0], "detail": v[1]} for k, v in results.items()}, indent=1))
    (out / "report.md").write_text(f"# {a.suite} {stamp}\n\n" + "\n".join(rows) + "\n")
    print("\n" + "\n".join(rows))
    print(f"\n{a.suite}: {'OK' if not bad else 'NOT OK'}  PASS={sum(v[0] == 'PASS' for v in results.values())} FAIL={sum(v[0] == 'FAIL' for v in results.values())} "
          f"MISSING={sum(v[0] == 'MISSING' for v in results.values())} SKIPPED={sum(v[0] == 'SKIPPED' for v in results.values())} CUT={sum(v[0] == 'CUT' for v in results.values())}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
