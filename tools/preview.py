#!/usr/bin/env python3
"""Stamped preview build for GitHub Pages (https://joherm96.github.io/team-logan-3d/). It NEVER pushes and never
changes Pages settings.

Why: Pages sends `cache-control: max-age=600` and an unstamped tree imports modules by bare path, so a returning
browser can keep old modules after a push. The preview is therefore built like a release: every own module, script and
stylesheet URL carries `?v=<hash8>` (tools/stamp.py), and the tree is served from a `gh-pages` branch, not from main.

  python3 tools/preview.py build --out DIR [--ref main] [--repo REPO]
      1. `git archive REF` of the repo into a temporary clean tree (release.archive_ref).
      2. validator, pipeline (--release), stamp, stamp --check and tests/audit_release.py in that tree
         (release.run_checks), EXCEPT the test-hook leak check: the preview keeps the ?test=1 / ?obs=1 hooks
         (window.__logan) because the deploy suite drives them.
      3. version.json is re-stamped with source_commit = the full sha of REF (stamp.plan / stamp.write).
      4. DIR receives the runtime set (stamp.RUNTIME) plus .nojekyll and nothing else. DIR must be new or empty.
  python3 tools/preview.py publish --out DIR [--repo REPO] [--branch gh-pages]
      account guard (gh api user must be joherm96), then commits DIR as the next commit of the local `gh-pages`
      branch (orphan on first use) through a temporary index: main's working tree and index are never touched.
      Prints the push command and the one Pages setting change; runs neither.
Stdlib only.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import release  # noqa: E402
import stamp  # noqa: E402

BRANCH = "gh-pages"
PAGES_REPO = "joherm96/team-logan-3d"


class PreviewError(Exception):
    pass


def git(repo, *args, env=None, check=True):
    r = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, env=env)
    if check and r.returncode != 0:
        raise PreviewError(f"git {' '.join(args)} exited {r.returncode}:\n{(r.stdout + r.stderr).strip()[-2000:]}")
    return r.stdout.strip()


def run_checks_keep_hooks(src, log):
    """release.run_checks with its test-hook leak check switched off (preview only; releases keep it)."""
    saved = release.leak_check
    release.leak_check = lambda root: []
    try:
        release.run_checks(src, lambda m: log(m.replace("leak check: ok", "leak check: skipped (preview keeps ?test=1 hooks)")))
    finally:
        release.leak_check = saved


def cmd_build(out, ref="main", repo=ROOT, log=print):
    repo, out = Path(repo).resolve(), Path(out).resolve()
    if out.exists() and any(out.iterdir()):
        raise PreviewError(f"--out {out} must be a new or empty directory")
    sha = git(repo, "rev-parse", "--verify", f"{ref}^{{commit}}")
    log(f"preview of {ref} = {sha}")
    with tempfile.TemporaryDirectory(prefix="logan-preview-") as td:
        src = Path(td) / "src"
        log(f"1. clean tree: git archive {sha[:12]} -> {src}")
        release.archive_ref(repo, sha, src)
        log("2. validator, pipeline, stamp, checks (no leak check)")
        run_checks_keep_hooks(src, log)
        # P3-20: minify own JS in this throwaway archive copy (never the repo) before stamping, so the digest matches.
        nfiles, b0, b1 = release.minify_tree(src)
        log(f"   minified {nfiles} own JS files: {b0:,} -> {b1:,} B")
        # stamp keeps an existing version.json while the digest is unchanged; drop it so source_commit = sha.
        (src / stamp.VERSION_JSON).unlink(missing_ok=True)
        stamp.write(src, stamp.plan(src, source_commit=sha))
        bad = stamp.stale(src, stamp.plan(src, source_commit=sha))
        if bad:
            raise PreviewError(f"stamp still stale after re-stamp: {bad}")
        out.mkdir(parents=True, exist_ok=True)
        copied = release.copy_into(src, out, stamp.RUNTIME)
    (out / ".nojekyll").write_text("", encoding="utf-8")
    ver = json.loads((out / stamp.VERSION_JSON).read_text(encoding="utf-8"))
    log(f"3. site -> {out}: {' '.join(copied)}; release {ver['release']}, source_commit {sha[:12]}")
    log(f"   local check (opens a browser): heavy python3 -P tests/run.py deploy --root {out}")
    return {"out": out, "sha": sha, "release": ver["release"]}


def cmd_publish(out, repo=ROOT, branch=BRANCH, guard=True, gh="gh", log=print):
    repo, out = Path(repo).resolve(), Path(out).resolve()
    if guard:
        log(f"account guard: {release.account_guard(gh)}")
    else:
        log("account guard: skipped (--no-account-guard; tests only)")
    vj = out / stamp.VERSION_JSON
    if not vj.is_file() or not (out / "index.html").is_file():
        raise PreviewError(f"{out} is not a preview build (run `python3 tools/preview.py build --out {out}` first)")
    ver = json.loads(vj.read_text(encoding="utf-8"))
    sha = ver.get("source_commit", "unknown")
    if stamp.stale(out, stamp.plan(out, source_commit=sha)):
        raise PreviewError(f"{out}: stamp is stale; rebuild it")
    parent = git(repo, "rev-parse", "--verify", "-q", f"refs/heads/{branch}^{{commit}}", check=False) or None
    with tempfile.TemporaryDirectory(prefix="logan-preview-idx-") as td:
        env = dict(os.environ, GIT_INDEX_FILE=str(Path(td) / "index"))
        git(repo, f"--work-tree={out}", "add", "-A", "-f", ".", env=env)
        tree = git(repo, "write-tree", env=env)
    if parent and git(repo, "rev-parse", f"{parent}^{{tree}}") == tree:
        log(f"{branch} already holds this tree at {parent[:12]}; nothing committed")
        commit = parent
    else:
        msg = f"Preview of {sha[:12]} (release {ver.get('release')}, built {ver.get('built')})"
        args = ["commit-tree", tree, "-m", msg] + (["-p", parent] if parent else [])
        commit = git(repo, *args)
        git(repo, "update-ref", f"refs/heads/{branch}", commit, *([parent] if parent else ["0" * 40]))
        log(f"committed {commit[:12]} on local {branch}" + (f" (parent {parent[:12]})" if parent else " (orphan)"))
    log("Next, by hand (this script never pushes or changes settings):\n"
        f"  git -C {repo} push origin {branch}\n"
        f"  # one time only: Pages source = branch {branch}, folder / (root)\n"
        f"  gh api -X PUT repos/{PAGES_REPO}/pages -f build_type=legacy -f 'source[branch]={branch}' -f 'source[path]=/'\n"
        f"  gh api repos/{PAGES_REPO}/pages --jq '.source'   # expect {{\"branch\":\"{branch}\",\"path\":\"/\"}}")
    return {"commit": commit, "tree": tree, "parent": parent}


def main(argv=None):
    ap = argparse.ArgumentParser(description="Stamped preview build for GitHub Pages; never pushes.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build", help="build a stamped site tree from a ref")
    b.add_argument("--out", required=True, help="new or empty directory for the site")
    b.add_argument("--ref", default="main", help="ref to build (default: main)")
    b.add_argument("--repo", default=str(ROOT))
    p = sub.add_parser("publish", help="commit a built tree to the local gh-pages branch (no push)")
    p.add_argument("--out", required=True, help="directory written by `build`")
    p.add_argument("--repo", default=str(ROOT))
    p.add_argument("--branch", default=BRANCH)
    p.add_argument("--gh", default="gh", help="gh binary for the account guard")
    p.add_argument("--no-account-guard", action="store_true", help="skip the guard (tests only)")
    a = ap.parse_args(argv)
    t0 = time.time()
    try:
        if a.cmd == "build":
            cmd_build(a.out, a.ref, a.repo)
        else:
            cmd_publish(a.out, a.repo, a.branch, not a.no_account_guard, a.gh)
    except (PreviewError, release.ReleaseError) as e:
        print(f"preview: ABORT: {e}", file=sys.stderr)
        return 1
    print(f"done in {time.time() - t0:.1f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
