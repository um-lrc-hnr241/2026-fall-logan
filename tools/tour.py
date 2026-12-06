#!/usr/bin/env python3
"""User's-eye visual tour of the Logan-3D site, for finding visual bugs after each release.

  python3 -P tools/tour.py <root-dir-or-URL> <outdir> [--tier high] [--only name,...]

Stops are read at run time from data/*.json (landmarks, train stops, town places, cast) plus 6 fixed street poses.
At each stop: 4 shots from 8 m away (N/E/S/W) looking at the target at eye height. Writes outdir/<stop>-<dir>.png,
a contact sheet per group (sheet-<group>.png, 4 per row, 400 px wide), index.html and tour.json.
--only takes stop names (e.g. lm-dry-well,place-gate) or group names (lm, train, place, cast, street).
Run heavy work via `heavy` on the shared Mac.
"""
import argparse
import html
import json
import math
import re
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

DIST, PITCH = 8.0, -0.05
DIRS = {"N": (0, -1), "E": (1, 0), "S": (0, 1), "W": (-1, 0)}  # camera offset from target
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]


def load(root, rel):
    """Read a data file from a dir or URL."""
    if re.match(r"https?://", root):
        with urllib.request.urlopen(root.rstrip("/") + "/" + rel, timeout=30) as r:
            return json.load(r)
    return json.loads((Path(root) / rel).read_text())


def build_stops(root):
    stops = []
    for it in load(root, "data/landmarks.json")["items"]:
        stops.append(("lm", "lm-" + it["id"], it["pos"][0], it["pos"][1]))
    for s in load(root, "data/train.json")["stops"]:
        stops.append(("train", "train-" + s["id"], s["x"], s["z"]))
    for p in load(root, "data/town.json")["places"]:
        stops.append(("place", "place-" + p["id"], p["pos"][0], p["pos"][1]))
    for f in load(root, "data/cast.json")["figures"]:
        pos = f.get("anchor") or f.get("pos") or (f.get("route") or [None])[0]
        if pos:
            stops.append(("cast", "cast-" + f["id"], pos[0], pos[1]))
    for z in (10, 26, 42, 58, 74, 90):
        stops.append(("street", f"street-z{z}", 0, z))
    return stops


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def sheet(files, out):
    """ffmpeg tile, 4 per row, 400 px wide each."""
    n = len(files)
    cmd = ["ffmpeg", "-y", "-loglevel", "error"]
    for f in files:
        cmd += ["-i", str(f)]
    cols = min(4, n)
    rows = math.ceil(n / cols)
    if n == 1:
        flt = "[0:v]scale=400:-1[o]"
    else:
        sc = "".join(f"[{i}:v]scale=400:250[s{i}];" for i in range(n))
        ins = "".join(f"[s{i}]" for i in range(n))
        flt = sc + ins + f"xstack=inputs={n}:layout=" + "|".join(f"{(i % cols) * 400}_{(i // cols) * 250}" for i in range(n)) + "[o]"
    cmd += ["-filter_complex", flt, "-map", "[o]", "-frames:v", "1", str(out)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        print("ffmpeg failed:", r.stderr[-300:], flush=True)
    return r.returncode == 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("root")
    ap.add_argument("outdir")
    ap.add_argument("--tier", default="high")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    out = Path(a.outdir)
    out.mkdir(parents=True, exist_ok=True)
    is_url = bool(re.match(r"https?://", a.root))
    server = None
    if is_url:
        base = a.root.rstrip("/") + "/"
    else:
        port = free_port()
        server = ThreadingHTTPServer(("127.0.0.1", port), partial(Quiet, directory=str(Path(a.root).resolve())))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{port}/"

    stops = build_stops(a.root if is_url else a.root)
    if a.only:
        want = {w.strip() for w in a.only.split(",") if w.strip()}
        stops = [s for s in stops if s[1] in want or s[0] in want]
        if not stops:
            sys.exit("--only matched no stops")
    t0 = time.time()
    result = {"root": a.root, "tier": a.tier, "stops": []}
    with sync_playwright() as pw:
        br = pw.chromium.launch(args=ARGS)
        pg = br.new_context(viewport={"width": 1280, "height": 800}).new_page()
        errs = []
        pg.on("console", lambda m: errs.append("console." + m.type + ": " + m.text[:300]) if m.type in ("error",) else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)[:300]))
        pg.goto(f"{base}?test=1&force3d=1&quality={a.tier}", wait_until="load", timeout=90000)
        pg.wait_for_function("window.__logan && window.__logan.ready", timeout=120000)
        has_step = pg.evaluate("typeof window.__logan.step === 'function'")
        pg.click("#entry-card button:visible", timeout=15000)
        for _ in range(200):
            if pg.evaluate("__logan.mode") == "WALK" or pg.evaluate("__logan.state().mode") == "WALK":
                break
            pg.evaluate("__logan.step && __logan.step(0.1)") if has_step else pg.wait_for_timeout(100)
        else:
            print("WARN: never reached WALK mode", flush=True)
        errs.clear()

        def advance(sec):
            if has_step:
                for _ in range(int(sec / 0.1)):
                    pg.evaluate("__logan.step(0.1)")
            else:
                pg.wait_for_timeout(int(sec * 1000))

        for group, name, tx, tz in stops:
            rec = {"name": name, "group": group, "target": [tx, tz], "shots": [], "errors": []}
            start = len(errs)
            for d, (dx, dz) in DIRS.items():
                x, z = tx + dx * DIST, tz + dz * DIST
                yaw = math.atan2(dx, dz)
                pg.evaluate("p => __logan.setPose(p)", {"x": x, "z": z, "yaw": yaw, "pitch": PITCH})
                advance(0.5)
                f = f"{name}-{d}.png"
                try:
                    pg.screenshot(path=str(out / f), timeout=30000)
                    rec["shots"].append(f)
                except Exception as e:
                    rec["errors"].append(f"screenshot {d} failed: {e.__class__.__name__}")
            rec["errors"] += errs[start:]
            result["stops"].append(rec)
            print(f"{name}: {len(rec['shots'])} shots, {len(rec['errors'])} errors", flush=True)
        br.close()
    if server:
        server.shutdown()

    sheets = {}
    for g in dict.fromkeys(s["group"] for s in result["stops"]):
        files = [out / f for s in result["stops"] if s["group"] == g for f in s["shots"]]
        # one sheet per group; split into chunks of 5 stops (20 shots) so tiles stay legible
        for i in range(0, len(files), 20):
            nm = f"sheet-{g}{'' if i == 0 else i // 20 + 1}.png"
            if sheet(files[i:i + 20], out / nm):
                sheets.setdefault(g, []).append(nm)
    result["sheets"] = sheets
    result["seconds"] = round(time.time() - t0)
    (out / "tour.json").write_text(json.dumps(result, indent=1))
    h = ["<!doctype html><meta charset=utf-8><title>Logan tour</title><body style='font:14px sans-serif;background:#222;color:#eee'>",
         f"<h1>Tour: {html.escape(a.root)} tier {a.tier} ({result['seconds']} s)</h1>"]
    for g, ns in sheets.items():
        h.append(f"<h2>{g}</h2>" + "".join(f"<a href='{n}'><img src='{n}' style='max-width:100%'></a>" for n in ns))
    for s in result["stops"]:
        h.append(f"<h3>{html.escape(s['name'])} @ {s['target']}</h3><div>" + "".join(f"<a href='{f}'><img src='{f}' width=300></a>" for f in s["shots"]) + "</div>")
        for e in s["errors"]:
            h.append(f"<pre style='color:#f88'>{html.escape(e)}</pre>")
    (out / "index.html").write_text("\n".join(h))
    nerr = sum(len(s["errors"]) for s in result["stops"])
    print(f"done: {len(result['stops'])} stops, {nerr} errors, {result['seconds']} s", flush=True)


if __name__ == "__main__":
    main()
