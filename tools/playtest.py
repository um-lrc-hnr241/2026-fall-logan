#!/usr/bin/env python3
"""Player's-eye playtest of a Logan-3D site (live preview by default). Real keyboard/mouse input, real time, GPU if the
machine has one. Read-only hooks only (?obs=1): it never teleports or steps time; it plays like a visitor would.

  python3 -P tools/playtest.py [--base URL] [--out DIR] [--mobile]

Writes DIR/NN-name.png for every step plus DIR/index.html (all shots with notes and the measured numbers) and
DIR/report.json. Exit code 1 if any check failed. Run browser work through `heavy` on the shared Mac.
"""
import argparse
import html
import json
import math
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

LIVE = "https://joherm96.github.io/team-logan-3d/"
ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = Path("/Users/jonahherman/Desktop/Michigan/Honors 241 - Westworld/Assignments/Course-wide/Team Portfolio/Logan-3D/progress/playtest")


class Run:
    def __init__(self, pg, out):
        self.pg, self.out, self.steps, self.fails, self.n = pg, out, [], [], 0

    def shot(self, name, note=""):
        self.n += 1
        f = f"{self.n:02d}-{name}.png"
        try:
            self.pg.screenshot(path=str(self.out / f), timeout=20000)
        except Exception as e:  # a hung compositor is itself a finding
            note += f" [screenshot failed: {e.__class__.__name__}]"
            f = None
        self.steps.append({"kind": "shot", "file": f, "name": name, "note": note})

    def check(self, name, ok, detail=""):
        self.steps.append({"kind": "check", "name": name, "ok": bool(ok), "detail": str(detail)[:300]})
        print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail != "" else ""), flush=True)
        if not ok:
            self.fails.append(name)

    def js(self, expr):
        return self.pg.evaluate(expr)

    def state(self):
        return self.js("window.__logan ? __logan.state() : null") or {}

    def pose(self):
        return self.js("window.__logan ? __logan.pose() : null") or {}

    def mode(self):
        return self.state().get("mode")

    def wait_mode(self, want, secs=6):
        t = time.time()
        while time.time() - t < secs:
            if self.mode() == want:
                return True
            self.pg.wait_for_timeout(100)
        return False


def hold(pg, keys, secs):
    for k in keys:
        pg.keyboard.down(k)
    pg.wait_for_timeout(int(secs * 1000))
    for k in reversed(keys):
        pg.keyboard.up(k)


def dist(a, b):
    return math.hypot(a.get("x", 0) - b.get("x", 0), a.get("z", 0) - b.get("z", 0))


def tour(pg, r, base):
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))

    # 1. landing
    pg.goto(base + "?obs=1", wait_until="load")
    pg.wait_for_function("window.__logan && __logan.ready", timeout=60000)
    pg.wait_for_timeout(2500)
    info = r.js("""(() => { const c = document.createElement('canvas').getContext('webgl2');
        const e = c && c.getExtension('WEBGL_debug_renderer_info');
        return {renderer: e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?', w: innerWidth, h: innerHeight}; })()""")
    r.steps.append({"kind": "info", "name": "renderer", "detail": json.dumps(info)})
    r.check("landing shows the entry card", pg.get_by_role("button", name="Enter the town").is_visible())
    r.shot("landing", "Landing: diorama of the town with the far landscape behind it.")

    # 2. enter
    pg.get_by_role("button", name="Enter the town").click()
    r.check("Enter reaches WALK", r.wait_mode("WALK", 8), r.mode())
    pg.wait_for_timeout(1200)
    r.shot("street", "First view of the street after the fly-in.")

    # 3. walk / run speeds (real time, real keys)
    pg.mouse.click(5, pg.viewport_size["height"] // 2)  # focus the page without hitting a button
    p0 = r.pose(); t0 = time.time(); hold(pg, ["KeyW"], 2.0); dt = time.time() - t0; p1 = r.pose()
    v = dist(p0, p1) / dt
    r.check("walk speed about 7 m/s", 5.0 <= v <= 8.0, f"{v:.1f} m/s")
    r.shot("after-walk", f"After holding W for 2 s: {v:.1f} m/s.")
    p0 = r.pose(); t0 = time.time(); hold(pg, ["Shift", "KeyW"], 1.5); dt = time.time() - t0; p1 = r.pose()
    v = dist(p0, p1) / dt
    r.check("run speed about 13 m/s", 9.5 <= v <= 14.5, f"{v:.1f} m/s")
    hold(pg, ["ArrowLeft"], 0.6)
    r.shot("look-left", "Turned left with the arrow key.")
    hold(pg, ["ArrowRight"], 1.2)
    r.shot("look-right", "Turned right.")
    hold(pg, ["ArrowLeft"], 0.6)
    hold(pg, ["KeyS"], 2.5)  # back towards the gate

    # 4. click a building: walks there and opens the reader
    places = r.js("__logan.places()") or []
    r.steps.append({"kind": "info", "name": "places", "detail": ", ".join(p["id"] for p in places)})
    target, sp = None, None
    for p in places:  # the first open building that is actually on screen, as a visitor would pick
        if p.get("status") in ("coming",) or not str(p["id"]).startswith("build-"):
            continue
        q = r.js(f"__logan.screenPos('{p['id']}')")
        if q and q.get("visible") and 40 < q["x"] < pg.viewport_size["width"] - 40 and 80 < q["y"] < pg.viewport_size["height"] - 80:
            target, sp = p, q; break
    if target:
        pg.mouse.click(sp["x"], sp["y"])
        ok = False
        for _ in range(150):
            pg.wait_for_timeout(100)
            if r.state().get("readerOpen"):
                ok = True; break
        r.check(f"clicking {target['id']} walks there and opens its page", ok, r.mode())
    else:
        r.check("an open building is on screen to click", False)
    pg.wait_for_timeout(1500)
    r.shot("reader-build", f"Page for {target and target['id']} inside the reader (Maze style).")
    try:
        fr = pg.frame_locator("#reader iframe")
        txt = fr.locator("body").inner_text(timeout=8000)
        r.check("Build page has the members' papers", len(txt) > 500, f"{len(txt)} chars")
        fr.locator("body").evaluate("b => window.scrollTo(0, document.body.scrollHeight * 0.4)")
        pg.wait_for_timeout(600)
        r.shot("reader-scrolled", "Scrolled into the papers.")
    except Exception as e:
        r.check("Build page text readable", False, e.__class__.__name__)
    pg.keyboard.press("Escape")
    r.check("Esc closes the page back to WALK", r.wait_mode("WALK", 4), r.mode())
    pg.wait_for_timeout(800)
    r.shot("after-close", "Back on the street, pushed out of the doorway.")

    # 5. walk-in door: turn (arrow keys) until facing the door, wait out the cooldown, walk in
    if target:
        want = target["approach"].get("yaw", 0)
        def diff():
            d = (want - r.pose().get("yaw", 0) + math.pi) % (2 * math.pi) - math.pi
            return d
        pg.keyboard.down("ArrowLeft")
        for _ in range(80):
            if abs(diff()) < 0.12: break
            pg.wait_for_timeout(40)
        pg.keyboard.up("ArrowLeft")
        r.steps.append({"kind": "info", "name": "door aim error (rad)", "detail": f"{diff():.2f}"})
        pg.wait_for_timeout(1600)
        opened = False
        pg.keyboard.down("KeyW")
        for _ in range(40):
            pg.wait_for_timeout(100)
            if r.state().get("readerOpen"):
                opened = True; break
        pg.keyboard.up("KeyW")
        r.check("walking into the door opens the page", opened, r.mode())
        if opened:
            pg.wait_for_timeout(800)
            r.shot("door-walk-in", "Opened by walking through the door.")
            pg.keyboard.press("Escape"); r.wait_mode("WALK", 4)

    # 6. M map
    pg.wait_for_timeout(1700)  # door cooldown
    pg.keyboard.press("KeyM")
    r.check("M opens the map", r.wait_mode("MAP", 5), r.mode())
    pg.wait_for_timeout(2500)
    r.shot("map", "M map: diorama table, Places list, you-are-here.")
    btn = pg.locator("button", has_text="Build 2")
    if btn.count():
        btn.first.click(); pg.wait_for_timeout(700)
        r.shot("map-card", "Place card for Build 2.")
        read = pg.get_by_role("button", name="Read it")
        if read.count():
            read.first.click()
            r.check("Read it opens the reader from the map", r.wait_mode("READER", 5), r.mode())
            pg.wait_for_timeout(1500)
            r.shot("map-reader", "Build 2 opened from the map.")
            pg.keyboard.press("Escape"); pg.wait_for_timeout(800)
    pg.keyboard.press("Escape")
    r.check("Esc leaves the map", r.wait_mode("WALK", 5), r.mode())
    pg.wait_for_timeout(800)

    # 7. sound
    mute = pg.locator(".sound-dock button").first
    if mute.count():
        before = mute.inner_text(); mute.click(); pg.wait_for_timeout(300); after = mute.inner_text()
        r.check("sound button toggles", before != after, f"{before!r} -> {after!r}")
        mute.click()

    # 8. archive
    pg.goto(base + "archive/", wait_until="load"); pg.wait_for_timeout(1200)
    r.shot("archive", "Skip-to-archive index page.")
    links = pg.locator("a[href]").evaluate_all("as => as.map(a => a.getAttribute('href'))")
    for want in ["builds/build-1.html", "dreams", "team"]:
        hit = next((l for l in links if want in l), None)
        if hit:
            pg.goto(base + "archive/" + hit.lstrip("./"), wait_until="load"); pg.wait_for_timeout(1000)
            r.shot("archive-" + want.split("/")[-1].replace(".html", ""), f"Archive page {hit}.")
            pg.go_back(wait_until="load")
    member = next((l for l in links if "members/" in l or "jonah" in l.lower()), None)
    if member:
        pg.goto(base + "archive/" + member.lstrip("./"), wait_until="load"); pg.wait_for_timeout(1000)
        r.shot("archive-member", f"Member page {member}.")
    r.check("no page errors", not errs, errs[:3])


def mobile(p, out, base):
    b = p.chromium.launch()
    ctx = b.new_context(**p.devices["iPhone 13"])
    pg = ctx.new_page(); r = Run(pg, out)
    pg.goto(base, wait_until="load"); pg.wait_for_timeout(3000)
    r.shot("phone", "Phone: should get the fallback / archive, not a broken 3D view.")
    b.close()
    return r


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=LIVE)
    ap.add_argument("--out", default=str(DEFAULT_OUT / time.strftime("%Y%m%d-%H%M")))
    ap.add_argument("--mobile", action="store_true")
    a = ap.parse_args(argv)
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    base = a.base if a.base.endswith("/") else a.base + "/"
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        r = Run(pg, out)
        try:
            tour(pg, r, base)
        except Exception as e:
            r.check("tour finished without crashing", False, f"{e.__class__.__name__}: {e}"[:300])
            r.shot("crash", "State when the tour crashed.")
        b.close()
        if a.mobile:
            r.steps += mobile(p, out, base).steps
    rows = []
    for s in r.steps:
        if s["kind"] == "shot":
            img = f'<img src="{html.escape(s["file"])}" loading="lazy">' if s["file"] else ""
            rows.append(f'<figure><figcaption><b>{html.escape(s["name"])}</b> {html.escape(s["note"])}</figcaption>{img}</figure>')
        elif s["kind"] == "check":
            rows.append(f'<p class="{"ok" if s["ok"] else "bad"}">{"PASS" if s["ok"] else "FAIL"} {html.escape(s["name"])} <small>{html.escape(s["detail"])}</small></p>')
        else:
            rows.append(f'<p class="info">{html.escape(s["name"])}: <small>{html.escape(s["detail"])}</small></p>')
    (out / "index.html").write_text(f"""<!DOCTYPE html><html><head><meta charset="utf-8"><title>Logan-3D playtest</title>
<style>body{{font:15px Georgia,serif;background:#1b1712;color:#efe3c8;max-width:1100px;margin:2rem auto;padding:0 1rem}}
img{{width:100%;border:1px solid #5a4a36}}figure{{margin:1.5rem 0}}.ok{{color:#9fd48a}}.bad{{color:#ff9a8a;font-weight:bold}}
.info{{color:#bfb39a}}small{{color:#bfb39a}}</style></head><body><h1>Logan-3D playtest</h1><p>{html.escape(base)} &middot;
{time.strftime('%Y-%m-%d %H:%M')} &middot; {len(r.fails)} failed</p>{''.join(rows)}</body></html>""")
    (out / "report.json").write_text(json.dumps({"base": base, "fails": r.fails, "steps": r.steps}, indent=1))
    print(f"report: {out / 'index.html'}  fails: {len(r.fails)}")
    return 1 if r.fails else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
